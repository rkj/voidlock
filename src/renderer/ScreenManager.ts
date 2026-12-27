import { Logger } from "@src/shared/Logger";
import { SessionManager } from "./SessionManager";
import { VALID_TRANSITIONS } from "./ScreenTransitions";
import { BrowserHistorySync } from "./BrowserHistorySync";
import type { CampaignShellMode } from "@src/renderer/ui/CampaignShell";

export const SCREEN_IDS = [
  "main-menu",
  "campaign",
  "mission-setup",
  "equipment",
  "mission",
  "debrief",
  "campaign-summary",
  "statistics",
  "engineering",
  "settings",
] as const;

export type ScreenId = (typeof SCREEN_IDS)[number];

export interface IScreen {
  show(...args: unknown[]): void;
  hide(): void;
}

/** One level of the navigation stack. */
export interface ScreenEntry {
  id: ScreenId;
  isCampaign: boolean;
  /** Campaign shell mode the screen was shown with. */
  mode?: CampaignShellMode;
  /** Campaign node the Ready Room was opened for. */
  nodeId?: string | null;
}

/** Receives the navigation the browser asks for. */
export interface ScreenNavigationHandler {
  /** Browser Back. */
  back(levels: number): void;
  /** Browser Forward. The stack ends with the screen to go to. */
  forward(stack: ScreenEntry[]): void;
  /** The player typed a different fragment. */
  urlChanged(id: ScreenId, isCampaign: boolean): void;
}

const MAIN_MENU: ScreenEntry = { id: "main-menu", isCampaign: false };

export function isScreenId(value: unknown): value is ScreenId {
  return SCREEN_IDS.some((id) => id === value);
}

function isShellMode(value: unknown): value is CampaignShellMode {
  return ["campaign", "statistics", "custom", "global", "none"].includes(
    String(value),
  );
}

function toEntry(value: unknown): ScreenEntry | null {
  if (typeof value !== "object" || value === null) return null;
  if (!("id" in value) || !isScreenId(value.id)) return null;
  const entry: ScreenEntry = {
    id: value.id,
    isCampaign: "isCampaign" in value && value.isCampaign === true,
  };
  const mode: unknown = "mode" in value ? value.mode : undefined;
  if (isShellMode(mode)) entry.mode = mode;
  const nodeId: unknown = "nodeId" in value ? value.nodeId : undefined;
  if (typeof nodeId === "string") entry.nodeId = nodeId;
  if (nodeId === null) entry.nodeId = null;
  return entry;
}

function toStack(values: unknown[] | null): ScreenEntry[] | null {
  if (!values) return null;
  const stack: ScreenEntry[] = [];
  for (const value of values) {
    const entry = toEntry(value);
    if (!entry) return null;
    stack.push(entry);
  }
  return stack;
}

/**
 * Owns which screen is displayed, the stack of screens the player came through
 * and, through BrowserHistorySync, the URL and the browser history.
 * Screen objects, the campaign shell and input contexts are driven by
 * NavigationOrchestrator.
 */
export class ScreenManager {
  private screens: Map<string, HTMLElement> = new Map();
  public currentScreen: ScreenId = "main-menu";
  private current: ScreenEntry = MAIN_MENU;
  /** Screens below the current one, oldest first. */
  public history: ScreenEntry[] = [];
  private sessionManager: SessionManager;
  private browser: BrowserHistorySync<ScreenEntry>;
  private handler: ScreenNavigationHandler;

  constructor(
    private onScreenChange: (id: ScreenId, isCampaign: boolean) => void,
  ) {
    this.sessionManager = new SessionManager();
    SCREEN_IDS.forEach((id) => this.registerScreen(id));

    // Default screen
    const el = this.screens.get("main-menu");
    if (el) el.style.display = "flex";

    this.handler = {
      back: (levels) => {
        for (let i = 0; i < levels; i++) this.goBack();
      },
      forward: (stack) => this.restoreStack(stack),
      urlChanged: (id, isCampaign) => this.onScreenChange(id, isCampaign),
    };

    this.browser = new BrowserHistorySync<ScreenEntry>({
      stack: () => [...this.history, this.current],
      hashOf: (entry) => (entry.id === "main-menu" ? "" : entry.id),
      onBack: (levels) => this.handler.back(levels),
      onForward: (saved) => this.onBrowserForward(saved),
      onManualHash: () => this.onManualHash(),
    });
  }

  public setNavigationHandler(handler: ScreenNavigationHandler) {
    this.handler = handler;
  }

  public destroy() {
    this.browser.destroy();
    this.history = [];
  }

  private registerScreen(id: ScreenId) {
    const el = document.getElementById(`screen-${id}`);
    if (el) {
      this.screens.set(id, el);
    } else {
      Logger.error(`Screen element #screen-${id} not found!`);
    }
  }

  public show(
    id: ScreenId,
    updateHash: boolean = true,
    isCampaign: boolean = false,
    skipHistory: boolean = false,
  ) {
    this.showEx({ id, updateHash, isCampaign, skipHistory, force: false });
  }

  /** Whether showEx would accept this screen now. */
  public canShow(id: ScreenId, force: boolean = false): boolean {
    if (force || id === this.currentScreen) return true;
    return VALID_TRANSITIONS[this.currentScreen]?.includes(id) ?? false;
  }

  /** Returns false, having changed nothing, when the transition is not allowed. */
  public showEx(params: {
    id: ScreenId;
    updateHash?: boolean;
    isCampaign?: boolean;
    skipHistory?: boolean;
    force?: boolean;
    /** The current screen is used up: do not keep it to go back to. */
    replace?: boolean;
  }): boolean {
    const {
      id,
      updateHash = true,
      isCampaign = false,
      skipHistory = false,
      force = false,
      replace = false,
    } = params;

    if (!this.canShow(id, force)) {
      Logger.error(
        `Invalid screen transition: ${this.currentScreen} -> ${id}`,
      );
      return false;
    }

    if (id === this.currentScreen) {
      this.commit({ ...this.current, id, isCampaign }, updateHash);
      return true;
    }

    if (!skipHistory) {
      this.history = this.historyFor(id, isCampaign, replace);
      this.browser.invalidateForward();
    }
    this.commit({ id, isCampaign }, updateHash);
    return true;
  }

  /** The stack below a screen reached by moving forward from the current one. */
  private historyFor(
    id: ScreenId,
    isCampaign: boolean,
    replace: boolean,
  ): ScreenEntry[] {
    const from = this.currentScreen;
    if (id === "main-menu") return [];
    // A finished campaign leaves nothing to go back to.
    if (id === "campaign-summary" || from === "campaign-summary") {
      return [MAIN_MENU];
    }
    // A mission and its debrief cannot be re-entered by going back.
    if (from === "mission" || (from === "debrief" && id === "mission")) {
      return this.history;
    }
    if (from === "debrief") {
      return id === "equipment" && isCampaign
        ? [MAIN_MENU, { id: "campaign", isCampaign: true }]
        : [MAIN_MENU];
    }
    return replace ? this.history : [...this.history, this.current];
  }

  private commit(entry: ScreenEntry, updateHash: boolean) {
    this.current = entry;
    this.currentScreen = entry.id;
    this.display(entry.id);
    this.sessionManager.saveState(entry.id, entry.isCampaign);
    if (updateHash) this.browser.sync();
  }

  private display(id: ScreenId) {
    this.screens.forEach((el, screenId) => {
      el.style.display = screenId === id ? "flex" : "none";
    });
  }

  /**
   * Goes one level back, skipping screens the caller can no longer restore and
   * levels that would show the screen already displayed.
   * Returns the screen now current, or null at the main menu.
   */
  public goBack(
    canRestore: (entry: ScreenEntry) => boolean = () => true,
  ): ScreenEntry | null {
    if (this.history.length === 0 && this.currentScreen === "main-menu") {
      return null;
    }
    let previous = this.history.pop();
    while (
      previous &&
      (previous.id === this.currentScreen || !canRestore(previous))
    ) {
      previous = this.history.pop();
    }
    const target = previous ?? MAIN_MENU;
    this.commit(target, true);
    return target;
  }

  /** Makes a previously recorded stack current again. */
  public restoreStack(stack: ScreenEntry[]) {
    const entry = stack[stack.length - 1];
    if (!entry) return;
    this.history = stack.slice(0, -1);
    this.commit(entry, true);
  }

  public getEntry(): ScreenEntry {
    return this.current;
  }

  /** Records on the current level what is needed to show it again. */
  public updateCurrent(patch: Pick<ScreenEntry, "mode" | "nodeId">) {
    this.current = { ...this.current, ...patch };
    this.browser.sync();
  }

  /** Forgets the screens browser Forward could still return to. */
  public dropForward() {
    this.browser.invalidateForward();
  }

  private onBrowserForward(saved: unknown[]) {
    const stack = toStack(saved);
    const here = [...this.history, this.current];
    if (
      !stack ||
      stack.length <= here.length ||
      here.some((entry, i) => stack[i].id !== entry.id)
    ) {
      return;
    }
    this.handler.forward(stack);
  }

  private onManualHash() {
    const hash = window.location.hash.replace("#", "") || "main-menu";
    if (!isScreenId(hash)) return;
    this.handler.urlChanged(
      hash,
      this.sessionManager.getScreenCampaignContext(hash),
    );
  }

  public forceShow(id: ScreenId, isCampaign: boolean = false) {
    this.commit({ id, isCampaign }, true);
  }

  public getScreenElement(id: string): HTMLElement | null {
    return this.screens.get(id) ?? null;
  }

  public getCurrentScreen(): ScreenId {
    return this.currentScreen;
  }

  public loadPersistedState(): {
    screenId: ScreenId;
    isCampaign: boolean;
  } | null {
    // URL hash takes precedence.
    const hash = window.location.hash.replace("#", "");
    if (hash === "") {
      this.browser.adopt();
      return null;
    }

    const persisted = this.sessionManager.loadState();
    let stack = toStack(this.browser.savedStack());
    if (stack?.[stack.length - 1]?.id !== hash) {
      const id = isScreenId(hash) ? hash : persisted?.screenId;
      if (!id) {
        this.browser.adopt();
        return null;
      }
      const isCampaign =
        persisted?.screenId === id ? persisted.isCampaign : false;
      stack =
        id === "main-menu" ? [MAIN_MENU] : [MAIN_MENU, { id, isCampaign }];
    }

    const entry = stack[stack.length - 1];
    this.history = stack.slice(0, -1);
    this.current = entry;
    this.currentScreen = entry.id;
    this.display(entry.id);
    this.sessionManager.saveState(entry.id, entry.isCampaign);
    this.browser.adopt();
    return { screenId: entry.id, isCampaign: entry.isCampaign };
  }
}
