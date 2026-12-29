import { missionBriefing } from "@src/renderer/i18n/missionBriefing";
import type {
  ScreenManager,
  ScreenId,
  ScreenEntry,
  ScreenNavigationHandler,
} from "@src/renderer/ScreenManager";
import type { CampaignShell, CampaignTabId, CampaignShellMode } from "@src/renderer/ui/CampaignShell";
import type { CampaignManager } from "@src/renderer/campaign/CampaignManager";
import type { ThemeManager } from "@src/renderer/ThemeManager";
import type { MissionSetupManager } from "./MissionSetupManager";
import type { SquadBuilder } from "@src/renderer/components/SquadBuilder";
import type { CampaignNode, CampaignState, MissionReport } from "@src/shared/campaign_types";
import type { SquadConfig } from "@src/shared/types";
import { MissionType } from "@src/shared/types";
import type { MainMenuScreen } from "@src/renderer/screens/MainMenuScreen";
import type { CampaignScreen } from "@src/renderer/screens/CampaignScreen";
import type { DebriefScreen } from "@src/renderer/screens/DebriefScreen";
import type { EquipmentScreen } from "@src/renderer/screens/EquipmentScreen";
import type { MissionSetupScreen } from "@src/renderer/screens/MissionSetupScreen";
import type { CampaignSummaryScreen } from "@src/renderer/screens/CampaignSummaryScreen";
import type { StatisticsScreen } from "@src/renderer/screens/StatisticsScreen";
import type { EngineeringScreen } from "@src/renderer/screens/EngineeringScreen";
import type { SettingsScreen } from "@src/renderer/screens/SettingsScreen";
import type { ModalService } from "@src/renderer/ui/ModalService";
import type { InputDispatcher } from "@src/renderer/InputDispatcher";
import { EventModal, OutcomeModal, eventOutcomeText } from "@src/renderer/ui/EventModal";
import { PRNG } from "@src/shared/PRNG";
import { CampaignEvents } from "@src/content/CampaignEvents";
import type { TutorialManager } from "@src/renderer/controllers/TutorialManager";
import { Logger } from "@src/shared/Logger";

import { I18nKeys } from "@src/renderer/i18n/keys";
import { t } from "@src/renderer/i18n";
import { isReadyRoomTutorial } from "@src/renderer/controllers/tutorialStage";
import { ConfigManager } from "@src/renderer/ConfigManager";

export interface NavigationScreens {
  mainMenu: MainMenuScreen;
  campaign: CampaignScreen;
  debrief: DebriefScreen;
  equipment: EquipmentScreen;
  missionSetup: MissionSetupScreen;
  campaignSummary: CampaignSummaryScreen;
  statistics: StatisticsScreen;
  engineering: EngineeringScreen;
  settings: SettingsScreen;
}

export interface NavigationOrchestratorCallbacks {
  showMainMenu: () => void;
  launchMission: () => void;
  /** Returns false when there is no saved mission to resume. */
  resumeMission: () => boolean;
  /** Asks the player to confirm, then ends the mission. */
  abortMission: () => void;
}

export interface NavigationOrchestratorConfig {
  screenManager: ScreenManager;
  campaignShell: CampaignShell;
  campaignManager: CampaignManager;
  themeManager: ThemeManager;
  modalService: ModalService;
  missionSetupManager: MissionSetupManager;
  squadBuilder: SquadBuilder;
  screens: NavigationScreens;
  tutorialManager: TutorialManager;
  inputDispatcher: InputDispatcher;
  callbacks: NavigationOrchestratorCallbacks;
}

export interface SwitchScreenParams {
  id: ScreenId;
  isCampaign?: boolean;
  updateHash?: boolean;
  force?: boolean;
  showArgs?: unknown[];
}

interface ShellState {
  mode: CampaignShellMode;
  tab: CampaignTabId;
  missionType?: string | null;
}

/** What a screen needs besides its own show() call. */
interface Presentation {
  /** null hides the campaign shell; left out, the screen's usual shell is used. */
  shell?: ShellState | null;
  showArgs?: unknown[];
  /** Runs once the screen is up, for tutorial messages. */
  after?: () => void;
}

interface NavigationRequest extends SwitchScreenParams {
  replace?: boolean;
  /** Loads the screen's data, after the previous screen has been left. */
  prepare?: () => Presentation;
}

/**
 * The single entry point for moving between screens. Forward navigation and
 * Back both go through here, so that the screen left is closed, the screen
 * entered is loaded and shown, and the campaign shell and its tab match.
 * ScreenManager holds the stack, the URL and the browser history.
 */
export class NavigationOrchestrator implements ScreenNavigationHandler {
  private screenManager: ScreenManager;
  private campaignShell: CampaignShell;
  private campaignManager: CampaignManager;
  private themeManager: ThemeManager;
  private modalService: ModalService;
  private missionSetupManager: MissionSetupManager;
  private squadBuilder: SquadBuilder;
  private screens: NavigationScreens;
  private tutorialManager: TutorialManager;
  private inputDispatcher: InputDispatcher;
  private callbacks: NavigationOrchestratorCallbacks;

  constructor(config: NavigationOrchestratorConfig) {
    this.screenManager = config.screenManager;
    this.campaignShell = config.campaignShell;
    this.campaignManager = config.campaignManager;
    this.themeManager = config.themeManager;
    this.modalService = config.modalService;
    this.missionSetupManager = config.missionSetupManager;
    this.squadBuilder = config.squadBuilder;
    this.screens = config.screens;
    this.tutorialManager = config.tutorialManager;
    this.inputDispatcher = config.inputDispatcher;
    this.callbacks = config.callbacks;
  }

  // --- Forward navigation ---

  /** Returns false, having changed nothing, when the transition is not allowed. */
  public switchScreen(
    id: ScreenId,
    isCampaign: boolean = false,
    updateHash: boolean = true,
    force: boolean = false,
  ): boolean {
    return this.navigate({ id, isCampaign, updateHash, force });
  }

  /** Switches to a screen whose show() takes arguments. */
  public switchScreenWithArgs(params: SwitchScreenParams): boolean {
    return this.navigate(params);
  }

  private navigate(request: NavigationRequest): boolean {
    const {
      id,
      isCampaign = false,
      updateHash = true,
      force = false,
      replace = false,
      showArgs,
      prepare,
    } = request;

    // Nothing may be closed before the transition is known to be allowed.
    if (this.screenManager.canShow(id, force)) this.leaveScreens();
    if (
      !this.screenManager.showEx({ id, updateHash, isCampaign, force, replace })
    ) {
      return false;
    }
    this.present({ showArgs, ...prepare?.() });
    return true;
  }

  private leaveScreens() {
    const current = this.screenManager.getCurrentScreen();
    if (
      current === "mission-setup" &&
      !this.missionSetupManager.currentCampaignNode
    ) {
      this.missionSetupManager.saveCurrentConfig();
    }
    if (current === "mission") {
      document
        .querySelectorAll("#soldier-panel, #right-panel")
        .forEach((panel) => panel.classList.remove("active"));
    }
    // Every screen object, so that no input context outlives its screen.
    this.allScreens.forEach((screen) => screen.hide());
  }

  /** Shows the screen ScreenManager has made current. */
  private present(presentation: Presentation = {}) {
    const entry = this.screenManager.getEntry();
    const shell =
      presentation.shell === undefined
        ? this.shellFor(entry)
        : presentation.shell;

    if (shell) {
      this.campaignShell.show(
        shell.mode,
        shell.tab,
        shell.mode !== "global",
        shell.missionType ?? null,
      );
    } else {
      this.campaignShell.hide();
    }

    this.getScreenObject(entry.id)?.show(...(presentation.showArgs ?? []));
    this.screenManager.updateCurrent({
      mode: shell?.mode,
      nodeId:
        entry.id === "equipment"
          ? (this.missionSetupManager.currentCampaignNode?.id ?? null)
          : undefined,
    });
    this.tutorialManager.onScreenShow(entry.id);
    presentation.after?.();
    this.applyScreenTransition(entry.id);
  }

  /** The campaign shell a screen is shown in when nothing else decides it. */
  private shellFor(entry: ScreenEntry): ShellState | null {
    const hasState = !!this.campaignManager.getState();
    const missionType = this.missionSetupManager.currentMissionType;

    switch (entry.id) {
      case "campaign":
        return { mode: "campaign", tab: "sector-map", missionType };
      case "mission-setup":
        return { mode: "custom", tab: "setup" };
      case "equipment":
        return entry.isCampaign
          ? { mode: "campaign", tab: "ready-room" }
          : { mode: "custom", tab: "setup" };
      case "statistics":
        return this.tabShell(entry.mode ?? "statistics", "stats", "statistics");
      case "engineering":
        return this.tabShell(
          entry.mode ?? (hasState ? "campaign" : "statistics"),
          "engineering",
          "statistics",
        );
      case "settings":
        return this.tabShell(
          entry.mode ?? (hasState ? "campaign" : "global"),
          "settings",
          "global",
        );
      default:
        return null;
    }
  }

  private tabShell(
    mode: CampaignShellMode,
    tab: CampaignTabId,
    withoutCampaign: CampaignShellMode,
  ): ShellState {
    if (mode !== "campaign") return { mode, tab };
    // A campaign that has since been abandoned has no tabs to show.
    if (!this.campaignManager.getState()) return { mode: withoutCampaign, tab };
    return {
      mode,
      tab,
      missionType: this.missionSetupManager.currentMissionType,
    };
  }

  private applyScreenTransition(id: ScreenId) {
    const el = this.screenManager.getScreenElement(id);
    if (el) {
      // Remove both possible transition classes
      el.classList.remove("screen-fade-in", "screen-slide-up");
      // Trigger reflow to ensure the animation can restart if we switch back quickly
      void el.offsetWidth;
      // Default to fade-in for a clean, snappy feel (< 200ms)
      el.classList.add("screen-fade-in");
    }
  }

  private get allScreens(): { hide: () => void }[] {
    return [
      this.screens.mainMenu,
      this.screens.campaign,
      this.screens.debrief,
      this.screens.equipment,
      this.screens.missionSetup,
      this.screens.campaignSummary,
      this.screens.statistics,
      this.screens.engineering,
      this.screens.settings,
    ].filter((s) => !!s);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private getScreenObject(id: ScreenId): { show: (...args: any[]) => void; hide: () => void } | null {
    switch (id) {
      case "main-menu":
        return this.screens.mainMenu;
      case "campaign":
        return this.screens.campaign;
      case "mission-setup":
        return this.screens.missionSetup;
      case "equipment":
        return this.screens.equipment;
      case "debrief":
        return this.screens.debrief;
      case "campaign-summary":
        return this.screens.campaignSummary;
      case "statistics":
        return this.screens.statistics;
      case "engineering":
        return this.screens.engineering;
      case "settings":
        return this.screens.settings;
      default:
        return null;
    }
  }

  public onShellTabChange(tabId: CampaignTabId) {
    const state = this.campaignManager.getState();
    const from = this.screenManager.getEntry().mode;
    // The flow the player is in decides, not whether a campaign save exists.
    const isCustomFlow =
      from === "custom" ||
      (from !== "campaign" &&
        !state &&
        this.missionSetupManager.currentCampaignNode === null);
    const stateMode: CampaignShellMode = state ? "campaign" : "statistics";
    const tabMode: CampaignShellMode = isCustomFlow ? "custom" : stateMode;

    switch (tabId) {
      case "setup":
        if (isCustomFlow) {
          this.openMissionSetup();
        } else {
          this.openEquipment(true);
        }
        break;
      case "sector-map":
        // The tab leaves a depot as surely as Escape, so it asks too
        // (voidlock-3dh80).
        if (this.screenManager.getCurrentScreen() !== "campaign" && this.hasOpenDepot()) {
          void this.askToLeaveForMap();
        } else {
          this.openCampaign();
        }
        break;
      case "ready-room":
        this.openEquipment(!!state);
        break;
      case "engineering":
        this.openTab("engineering", stateMode);
        break;
      case "stats":
        this.openTab("statistics", tabMode);
        break;
      case "settings":
        this.openTab("settings", tabMode);
        break;
      case "main-menu":
        this.callbacks.showMainMenu();
        break;
    }
  }

  private openTab(
    id: "statistics" | "engineering" | "settings",
    mode: CampaignShellMode,
    force: boolean = false,
  ) {
    const tab: CampaignTabId = id === "statistics" ? "stats" : id;
    this.navigate({
      id,
      isCampaign: mode === "campaign" || (id === "settings" && mode === "custom"),
      force,
      prepare: () => ({
        shell: this.tabShell(
          mode,
          tab,
          id === "settings" ? "global" : "statistics",
        ),
      }),
    });
  }

  /** Forward navigation asked for by a menu button or by a typed URL. */
  public handleExternalScreenChange(
    id: ScreenId,
    isCampaign: boolean = false,
  ) {
    Logger.info(`NavOrch: handleExternalScreenChange(${id}, isCampaign=${isCampaign})`);
    const state = this.campaignManager.getState();
    const noNode = this.missionSetupManager.currentCampaignNode === null;

    switch (id) {
      case "campaign":
        this.openCampaign(true);
        break;
      case "campaign-summary":
        if (state) {
          this.openSummary(state, true);
        } else {
          this.callbacks.showMainMenu();
        }
        break;
      case "mission-setup":
        if (isCampaign && this.missionSetupManager.rehydrateCampaignNode()) {
          this.openEquipment(true);
        } else {
          this.openMissionSetup(true);
        }
        break;
      case "equipment":
        if (isCampaign && noNode) {
          this.missionSetupManager.rehydrateCampaignNode();
        }
        this.openEquipment(
          isCampaign || !!this.missionSetupManager.currentCampaignNode,
        );
        break;
      case "statistics":
        this.openTab(
          "statistics",
          !isCampaign && noNode && !state ? "custom" : "statistics",
          true,
        );
        break;
      case "engineering":
        this.openTab(
          "engineering",
          isCampaign || state ? "campaign" : "statistics",
          true,
        );
        break;
      case "settings": {
        const fallback: CampaignShellMode =
          !isCampaign && noNode ? "custom" : "global";
        this.openTab("settings", state ? "campaign" : fallback, true);
        break;
      }
      case "main-menu":
        this.callbacks.showMainMenu();
        break;
      case "mission":
        if (!this.callbacks.resumeMission()) this.callbacks.showMainMenu();
        break;
      case "debrief":
        // A debrief only exists right after a mission or a replay import.
        break;
    }
  }

  /**
   * The sector map is hidden until the mission after the tutorial is done
   * (docs/spec/tutorial.md section 3): this is that mission's node, whose Ready
   * Room stands in for the map. That node is a combat one; an older campaign
   * with a Supply Depot or an Event there needs the map for it.
   */
  private tutorialNode(): CampaignNode | undefined {
    const state = this.campaignManager.getState();
    if (!isReadyRoomTutorial(state)) return undefined;
    const node = state?.nodes.find((n) => n.status === "Accessible");
    if (node?.type !== "Combat") return undefined;
    return this.campaignManager.canEnterNode(node.id) ? node : undefined;
  }

  private openCampaign(force: boolean = false) {
    const tutorialNode = this.tutorialNode();
    if (tutorialNode) {
      this.onCampaignNodeSelect(tutorialNode);
      return;
    }
    const state = this.campaignManager.getState();
    Logger.info(`NavOrch: openCampaign, history=${state?.history?.length}`);
    if (state && (state.status === "Victory" || state.status === "Defeat")) {
      this.openSummary(state, true);
      return;
    }
    // A depot left by way of the main menu is still open, as after a reload
    // (voidlock-3dh80).
    const reopen =
      this.screenManager.getCurrentScreen() === "main-menu" && this.hasOpenDepot();
    this.navigate({
      id: "campaign",
      isCampaign: true,
      force,
      prepare: () => this.prepareCampaign(),
    });
    if (reopen) this.openEquipment(true);
  }

  private openSummary(state: CampaignState, force: boolean) {
    const shown = this.navigate({
      id: "campaign-summary",
      isCampaign: true,
      force,
      showArgs: [state],
    });
    // An Ironman defeat ends the save, cloud copy included, once the summary
    // is up; the screen keeps its own reference to the state (voidlock-ehfh1).
    if (
      shown &&
      state.status === "Defeat" &&
      state.rules.difficulty === "Ironman"
    ) {
      ConfigManager.clearCampaign();
      this.campaignManager.deleteSave();
    }
  }

  private openMissionSetup(force: boolean = false) {
    this.navigate({
      id: "mission-setup",
      force,
      prepare: () => this.prepareMissionSetup(),
    });
  }

  private openEquipment(isCampaign: boolean, replace: boolean = false) {
    this.navigate({
      id: "equipment",
      isCampaign,
      replace,
      prepare: () => this.prepareEquipment(isCampaign),
    });
  }

  // --- Loading a screen's data ---

  private prepareCampaign(): Presentation {
    this.applyCampaignTheme();
    const state = this.campaignManager.getState();
    if (state && state.history?.length === 2 && !state.rules.skipPrologue) {
      return {
        after: () => this.tutorialManager.triggerEvent("sector_map_intro"),
      };
    }
    return {};
  }

  private prepareMissionSetup(): Presentation {
    this.missionSetupManager.currentCampaignNode = null;
    this.missionSetupManager.loadAndApplyConfig(false);
    this.squadBuilder.update(
      this.missionSetupManager.currentSquad,
      this.missionSetupManager.currentMissionType,
      false,
    );
    return {};
  }

  private prepareEquipment(isCampaign: boolean): Presentation {
    this.dropClearedNode();
    this.applyCampaignTheme();
    this.missionSetupManager.loadAndApplyConfig(isCampaign);
    this.screens.equipment.setCampaign(isCampaign);

    const state = this.campaignManager.getState();
    const node = this.missionSetupManager.currentCampaignNode;
    const isPrologue = isCampaign && (
      node?.missionType === MissionType.Prologue ||
      this.missionSetupManager.currentMissionType === MissionType.Prologue
    );
    const isMission2Tutorial = isCampaign && isReadyRoomTutorial(state);

    // A Supply Depot right after the prologue is a node the player spends: it
    // opens, or there would be nothing to do on it.
    // With no node, the hub was opened from the map: nothing is being launched.
    const locked =
      isPrologue || (isMission2Tutorial && !!node && node.type !== "Shop");

    this.screens.equipment.setPrologue(isPrologue);
    this.screens.equipment.setStoreLocked(locked);
    // The mission after the tutorial takes two.
    this.screens.equipment.setOpenSlots(!locked ? 4 : isPrologue ? 1 : 2);
    this.screens.equipment.setShop(node?.type === "Shop");
    this.screens.equipment.setHasNodeSelected(!!node);
    this.screens.equipment.setBriefing(isCampaign ? missionBriefing(node) : "");
    this.screens.equipment.updateConfig(this.missionSetupManager.currentSquad);

    return {
      shell: isCampaign
        ? {
            mode: "campaign",
            tab: "ready-room",
            missionType: locked ? MissionType.Prologue : null,
          }
        : { mode: "custom", tab: "setup" },
      after: () => {
        // Its text says the armory is restricted, which a Supply Depot is not.
        if (isMission2Tutorial && locked) {
          this.tutorialManager.triggerEvent("ready_room_intro");
        }
        if (isCampaign && state?.history?.length === 2 && !state?.rules.skipPrologue) {
          this.tutorialManager.triggerEvent("squad_selection_intro");
        }
      },
    };
  }

  public applyCampaignTheme() {
    const themeId = this.missionSetupManager.currentThemeId;
    this.themeManager.setTheme(themeId);
  }

  private liveNode(id: string): CampaignNode | undefined {
    return this.campaignManager.getState()?.nodes?.find((n) => n.id === id);
  }

  private dropClearedNode() {
    const node = this.missionSetupManager.currentCampaignNode;
    if (node && this.liveNode(node.id)?.status === "Cleared") {
      this.missionSetupManager.currentCampaignNode = null;
    }
  }

  /**
   * A shop is used up once the player leaves it, by any exit. Call only after
   * the Ready Room has been left, so that what was bought is saved first.
   */
  private resolveShop() {
    const node = this.missionSetupManager.currentCampaignNode;
    if (node?.type !== "Shop") return;
    if (this.liveNode(node.id)?.status !== "Cleared") {
      this.campaignManager.advanceCampaignWithoutMission(node.id, 0, 0);
    }
    this.missionSetupManager.currentCampaignNode = null;
    this.screenManager.dropForward();
  }

  // --- Back ---

  /**
   * The one Back action, for the on-screen controls, Escape, Q and browser Back.
   * It closes whatever is on top of the screen, otherwise leaves the screen.
   */
  public goBack() {
    if (this.inputDispatcher.dismissTopOverlay()) return;

    switch (this.screenManager.getCurrentScreen()) {
      case "mission":
        this.callbacks.abortMission();
        break;
      case "debrief":
        this.continueFromDebrief();
        break;
      case "campaign-summary":
        this.callbacks.showMainMenu();
        break;
      default:
        this.popScreens(1);
    }
  }

  /** The player has gone into a Supply Depot and not used it up. */
  private hasOpenDepot(): boolean {
    const node = this.missionSetupManager.currentCampaignNode;
    const live = node ? this.liveNode(node.id) : undefined;
    return (
      live?.type === "Shop" &&
      live.status !== "Cleared" &&
      live.status !== "Skipped" &&
      this.campaignManager.getState()?.currentNodeId === live.id
    );
  }

  /** The depot is on screen. */
  private isInDepot(): boolean {
    return (
      this.screenManager.getCurrentScreen() === "equipment" && this.hasOpenDepot()
    );
  }

  private async askToLeaveForMap() {
    const leave = await this.modalService.confirm(
      t(I18nKeys.screen.equipment.leave_depot),
    );
    if (!leave || !this.hasOpenDepot()) return;
    this.navigate({
      id: "campaign",
      isCampaign: true,
      prepare: () => {
        this.resolveShop();
        return this.prepareCampaign();
      },
    });
  }

  private async askToLeaveDepot(levels: number) {
    const leave = await this.modalService.confirm(
      t(I18nKeys.screen.equipment.leave_depot),
    );
    if (leave && this.isInDepot()) this.popScreens(levels, true);
  }

  /** Leaving a depot uses it up, so confirm before changing screens. */
  private popScreens(levels: number, leaveDepot: boolean = false) {
    if (!leaveDepot && this.isInDepot()) {
      void this.askToLeaveDepot(levels);
      return;
    }
    const leaving = this.screenManager.getCurrentScreen();
    if (this.screenManager.history.length === 0 && leaving === "main-menu") {
      // Nothing is below the main menu, so this changes nothing.
      this.screenManager.goBack();
      return;
    }

    this.leaveScreens();
    if (leaving === "equipment") this.resolveShop();
    let entry: ScreenEntry | null = null;
    for (let i = 0; i < levels; i++) {
      entry =
        this.screenManager.goBack((candidate) => this.canRestore(candidate)) ??
        entry;
    }
    if (entry) this.reveal(entry);
  }

  private canRestore(entry: ScreenEntry): boolean {
    switch (entry.id) {
      case "mission":
      case "debrief":
      case "campaign-summary":
        return false;
      case "campaign":
        // Back never uncovers the map the tutorial still hides.
        return !this.tutorialNode();
      case "equipment": {
        if (!entry.isCampaign) return true;
        if (!this.campaignManager.getState()) return false;
        // A Ready Room whose node has been played or passed by is gone.
        const node = entry.nodeId ? this.liveNode(entry.nodeId) : undefined;
        return node?.status !== "Cleared" && node?.status !== "Skipped";
      }
      default:
        return true;
    }
  }

  /** Reloads and shows a screen the player is returning to. */
  private reveal(entry: ScreenEntry) {
    const state = this.campaignManager.getState();
    switch (entry.id) {
      case "campaign": {
        // A reload can return to a level the map was on.
        const tutorialNode = this.tutorialNode();
        if (state && (state.status === "Victory" || state.status === "Defeat")) {
          this.openSummary(state, true);
        } else if (tutorialNode) {
          this.onCampaignNodeSelect(tutorialNode, { replace: true });
        } else {
          this.present(this.prepareCampaign());
        }
        break;
      }
      case "mission-setup":
        this.present(this.prepareMissionSetup());
        break;
      case "equipment":
        this.restoreNode(entry);
        this.present(this.prepareEquipment(entry.isCampaign));
        break;
      case "campaign-summary":
        this.present({ showArgs: [state] });
        break;
      default:
        this.present();
    }
  }

  private restoreNode(entry: ScreenEntry) {
    if (!entry.isCampaign || entry.nodeId === null) {
      this.missionSetupManager.currentCampaignNode = null;
    } else if (entry.nodeId !== undefined) {
      this.missionSetupManager.currentCampaignNode =
        this.liveNode(entry.nodeId) ?? null;
    } else if (!this.missionSetupManager.currentCampaignNode) {
      this.missionSetupManager.rehydrateCampaignNode();
    }
  }

  /** Puts a screen back after a page load, or falls back to the main menu. */
  public restore(id: ScreenId, isCampaign: boolean) {
    const entry = this.screenManager.getEntry();
    const state = this.campaignManager.getState();
    const finished = state?.status === "Victory" || state?.status === "Defeat";

    if (
      id === "main-menu" ||
      id === "debrief" ||
      (id === "campaign-summary" && !finished) ||
      (id === "equipment" && isCampaign && !state)
    ) {
      this.callbacks.showMainMenu();
    } else if (entry.id === id && entry.mode !== undefined && id !== "mission") {
      this.reveal(entry);
    } else {
      this.handleExternalScreenChange(id, isCampaign);
    }
  }

  // --- Browser history ---

  public back(levels: number) {
    const current = this.screenManager.getCurrentScreen();
    if (
      levels === 1 ||
      current === "mission" ||
      current === "debrief" ||
      current === "campaign-summary"
    ) {
      this.goBack();
    } else if (!this.inputDispatcher.dismissTopOverlay()) {
      this.popScreens(levels);
    }
  }

  public forward(stack: ScreenEntry[]) {
    const current = this.screenManager.getCurrentScreen();
    const target = stack[stack.length - 1];
    if (
      current === "mission" ||
      current === "debrief" ||
      !this.canRestore(target) ||
      this.inputDispatcher.dismissTopOverlay()
    ) {
      return;
    }
    this.leaveScreens();
    this.screenManager.restoreStack(stack);
    this.reveal(target);
  }

  public urlChanged(id: ScreenId, isCampaign: boolean) {
    const current = this.screenManager.getCurrentScreen();
    if (id === current) return;
    if (current === "mission" || current === "debrief") {
      this.goBack();
      return;
    }
    if (this.inputDispatcher.dismissTopOverlay()) return;

    const history = this.screenManager.history;
    const index = history.map((entry) => entry.id).lastIndexOf(id);
    if (index !== -1) {
      this.popScreens(history.length - index);
    } else if (this.screenManager.canShow(id)) {
      this.handleExternalScreenChange(id, isCampaign);
    }
  }

  // --- Flow ---

  public onCampaignNodeSelect(
    node: CampaignNode,
    options: { replace?: boolean } = {},
  ) {
    // Ensure the engine's state reflects the selected node (Fixes voidlock-fxlcc)
    if (!this.campaignManager.selectNode(node.id)) {
      // Refused: the node is spent, or the campaign is over (voidlock-kar9d).
      this.openCampaign();
      return;
    }

    if (node.type === "Shop") {
      this.missionSetupManager.currentCampaignNode = node;
      this.openEquipment(true, options.replace);
      return;
    }

    if (node.type === "Event") {
      const prng = new PRNG(node.mapSeed);
      const event =
        CampaignEvents[Math.floor(prng.next() * CampaignEvents.length)];

      const modal = new EventModal(this.modalService, (choice) => {
        const rosterSize = this.campaignManager.getState()?.roster.length ?? 0;
        const outcome = this.campaignManager.applyEventChoice(
          node.id,
          choice,
          prng,
        );

        const outcomeModal = new OutcomeModal(this.modalService, () => {
          if (outcome.ambush) {
            // Ambush triggers a combat mission at this node
            // The node type has been updated to Combat in the campaign state
            this.onCampaignNodeSelect(node);
          } else {
            this.openCampaign();
          }
        });
        const recruit = choice.reward?.recruit
          ? this.campaignManager.getState()?.roster[rosterSize]
          : undefined;
        void outcomeModal.show(event.title, recruit ? eventOutcomeText(outcome.text, recruit) : outcome.text);
      }, this.campaignManager.getState() ?? { scrap: 0, intel: 0 });
      void modal.show(event);
      return;
    }

    this.missionSetupManager.currentCampaignNode = node;
    this.missionSetupManager.currentSeed = node.mapSeed;
    this.missionSetupManager.currentMissionType =
      node.missionType || MissionType.RecoverIntel;
    this.missionSetupManager.currentStaticMapData = undefined;

    this.missionSetupManager.saveCurrentConfig();
    this.openEquipment(true, options.replace);
  }

  /** Returns from a mission that ended without a debrief. */
  public leaveMission() {
    if (this.screenManager.getCurrentScreen() === "mission") this.popScreens(1);
  }

  private debriefDestination(report: MissionReport | null) {
    const state = this.campaignManager.getState();
    if (!state || report?.nodeId === "custom") return { id: "main-menu" } as const;
    if (state.status === "Victory" || state.status === "Defeat") {
      return { id: "campaign-summary", state } as const;
    }
    const nextNode = isReadyRoomTutorial(state)
      ? state.nodes.find((node) => node.status === "Accessible")
      : undefined;
    if (nextNode && nextNode.type !== "Event") {
      return { id: "equipment", node: nextNode } as const;
    }
    return { id: "campaign", event: nextNode } as const;
  }

  public debriefReturnLabel(report: MissionReport): string {
    const keys = I18nKeys.screen.debrief;
    const destination = this.debriefDestination(report);
    return t({
      "main-menu": keys.return,
      "campaign": keys.return_campaign,
      "campaign-summary": keys.return_summary,
      "equipment": keys.return_ready_room,
    }[destination.id]);
  }

  /** The debrief's Return button, and Back on the debrief. */
  public continueFromDebrief() {
    if (this.screenManager.getCurrentScreen() !== "debrief") return;

    const destination = this.debriefDestination(this.screens.debrief.getReport());
    switch (destination.id) {
      case "main-menu":
        this.callbacks.showMainMenu();
        break;
      case "campaign-summary":
        this.openSummary(destination.state, false);
        break;
      case "equipment":
        this.onCampaignNodeSelect(destination.node);
        break;
      case "campaign":
        this.openCampaign();
        if (destination.event) this.onCampaignNodeSelect(destination.event);
        break;
    }
  }

  private persistEquipment(config: SquadConfig) {
    config.soldiers.forEach((soldier) => {
      if (soldier.id) {
        this.campaignManager.assignEquipment(soldier.id, {
          rightHand: soldier.rightHand,
          leftHand: soldier.leftHand,
          body: soldier.body,
          feet: soldier.feet,
        });
      }
    });
    this.missionSetupManager.currentSquad = config;
    this.missionSetupManager.saveCurrentConfig();
  }

  /** The Ready Room's Back button and Escape, and the depot's Exit Hub. */
  public onEquipmentBack(config: SquadConfig) {
    this.persistEquipment(config);
    this.goBack();
  }

  public onLaunchMission(config: SquadConfig) {
    if (config.soldiers.filter(s => !!s).length === 0) {
      void this.modalService.alert(t(I18nKeys.screen.equipment.error_empty_squad));
      return;
    }
    this.persistEquipment(config);
    this.callbacks.launchMission();
  }

  public onShowSummary() {
    const state = this.campaignManager.getState();
    if (state) this.openSummary(state, false);
  }
}
