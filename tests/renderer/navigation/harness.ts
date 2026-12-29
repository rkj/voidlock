/**
 * Boots the real GameApp on the real index.html, with only the simulation
 * worker and the canvas renderer replaced. Import this before anything that
 * pulls in application modules.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { vi, expect } from "vitest";
import { GameApp } from "@src/renderer/app/GameApp";
import { SCREEN_IDS, type ScreenId } from "@src/renderer/ScreenManager";
import type { MissionReport, CampaignNode } from "@src/shared/campaign_types";

const worker = vi.hoisted(() => {
  const state: { persistedMission: unknown; calls: Record<string, ReturnType<typeof vi.fn>> } = {
    persistedMission: null,
    calls: {},
  };
  return state;
});

vi.mock("@src/client/GameClient", () => ({
  GameClient: vi.fn().mockImplementation(() => {
    const client: Record<string, unknown> = {
      getIsPaused: vi.fn().mockReturnValue(false),
      getTargetScale: vi.fn().mockReturnValue(1),
      getTimeScale: vi.fn().mockReturnValue(1),
      getReplayData: vi.fn().mockReturnValue(null),
      loadPersistedMissionState: vi.fn(() => worker.persistedMission),
      // Returns what puts the mission's speed back.
      holdForDialog: vi.fn().mockReturnValue(vi.fn()),
    };
    worker.calls = {};
    return new Proxy(client, {
      get: (target, property) => {
        if (typeof property !== "string" || property === "then") return undefined;
        target[property] ??= vi.fn();
        worker.calls[property] = target[property] as ReturnType<typeof vi.fn>;
        return target[property];
      },
    });
  }),
}));

vi.mock("@src/renderer/Renderer", () => ({
  Renderer: vi.fn().mockImplementation(() => ({
    render: vi.fn(),
    destroy: vi.fn(),
    setCellSize: vi.fn(),
    setUnitStyle: vi.fn(),
    setOverlay: vi.fn(),
  })),
}));

export const simulation = worker;

// Each case boots the whole app, which is slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

const page = readFileSync(resolve(process.cwd(), "src/index.html"), "utf8");
const bodyMarkup = new DOMParser().parseFromString(page, "text/html").body;
bodyMarkup.querySelectorAll("script").forEach((script) => script.remove());

export function preparePage() {
  // A desktop: every query matches but the coarse pointer, which would put a
  // question before each sector node (voidlock-j8t1k).
  window.matchMedia = vi.fn((query: string) => ({
    matches: !query.includes("pointer"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue(
    new Proxy({}, { get: () => vi.fn() }),
  );
  document.body.innerHTML = bodyMarkup.innerHTML;
}

/** A fresh browser tab: empty storage and a history entry of its own. */
export async function newApp(): Promise<GameApp> {
  localStorage.clear();
  worker.persistedMission = null;
  window.history.pushState(null, "", "/");
  return reload();
}

/** What a page reload does: same storage, same history entry, new app. */
export async function reload(): Promise<GameApp> {
  preparePage();
  const app = new GameApp();
  await app.initialize();
  app.start();
  return app;
}

export async function closeApp(app: GameApp) {
  app.destroy();
  await pause();
}

/** Lets queued history traversals and their events run. */
export function pause(ms: number = 25): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

export const nav = (app: GameApp) => app.registry.navigationOrchestrator;
export const screens = (app: GameApp) => app.registry.screenManager;

export function startCampaign(app: GameApp, skipPrologue: boolean = true) {
  app.registry.campaignManager.startNewCampaign({
    seed: 7,
    difficulty: "Standard",
    overrides: { skipPrologue },
  });
}

export function campaign(app: GameApp) {
  const state = app.registry.campaignManager.getState();
  if (!state) throw new Error("No campaign");
  return state;
}

/** The first open node of the sector map, as the given kind. */
export function openNode(app: GameApp, type: CampaignNode["type"] = "Combat"): CampaignNode {
  const node = campaign(app).nodes.find((n) => n.status === "Accessible");
  if (!node) throw new Error("No open node");
  node.type = type;
  return node;
}

export function report(nodeId: string = "custom"): MissionReport {
  return {
    nodeId,
    seed: 1,
    result: "Won",
    aliensKilled: 0,
    scrapGained: 0,
    intelGained: 0,
    timeSpent: 1000,
    soldierResults: [],
  };
}

export function press(key: string, init: KeyboardEventInit = {}) {
  const target = document.activeElement ?? document.body;
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }),
  );
}

export function click(selector: string) {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`Nothing matches ${selector}`);
  element.click();
}

export function displayedScreens(): ScreenId[] {
  return SCREEN_IDS.filter(
    (id) => document.getElementById(`screen-${id}`)?.style.display !== "none",
  );
}

/** Screen input contexts currently on the stack. */
export function screenContexts(app: GameApp): string[] {
  const stack = Reflect.get(app.registry.inputDispatcher, "contextStack") as { id: string }[];
  return stack
    .map((context) => context.id)
    .filter((id) => SCREEN_IDS.some((screen) => screen === id));
}

export function shell(): { visible: boolean; tab: string | null } {
  const visible =
    document.getElementById("screen-campaign-shell")?.style.display !== "none";
  const tab = visible
    ? (document.querySelector("#screen-campaign-shell .shell-tab.active")?.getAttribute("data-id") ?? null)
    : null;
  return { visible, tab };
}

export const modalCount = () => document.querySelectorAll(".modal-backdrop").length;

export function historyIds(app: GameApp): ScreenId[] {
  return screens(app).history.map((entry) => entry.id);
}

/** The screen, the screen object that is live, and the URL all agree. */
export async function expectOn(app: GameApp, id: ScreenId) {
  expect(screens(app).getCurrentScreen()).toBe(id);
  expect(displayedScreens()).toEqual([id]);
  expect(screenContexts(app)).toEqual(id === "mission" ? [] : [id]);
  await vi.waitFor(() =>
    expect(window.location.hash).toBe(id === "main-menu" ? "" : `#${id}`),
  );
}
