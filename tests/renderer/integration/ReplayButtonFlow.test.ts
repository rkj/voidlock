/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { GameApp } from "@src/renderer/app/GameApp";

// Mock dependencies
vi.mock("@package.json", () => ({
  default: { version: "1.0.0" },
}));

// We need a way to trigger the GameClient callbacks
let stateUpdateCallback: ((state: any) => void) | null = null;

const mockGameClient = {
  freezeForDialog: vi.fn(), unfreezeFromDialog: vi.fn(),
  init: vi.fn(), pause: vi.fn(), resume: vi.fn(),
  onStateUpdate: vi.fn((cb) => {
    stateUpdateCallback = cb;
  }),
  queryState: vi.fn(),
  stop: vi.fn(),
  clearMissionData: vi.fn(),
  loadPersistedMissionState: vi.fn().mockReturnValue(null),
  getIsPaused: vi.fn().mockReturnValue(false),
  getTargetScale: vi.fn().mockReturnValue(1.0),
  getTimeScale: vi.fn().mockReturnValue(1.0),
  setTimeScale: vi.fn(),
  togglePause: vi.fn(),
  seek: vi.fn(),
  toggleDebugOverlay: vi.fn(),
  toggleLosOverlay: vi.fn(),
  getReplayData: vi.fn().mockReturnValue({ seed: 12345, commands: [] }),
  forceWin: vi.fn(),
  forceLose: vi.fn(),
  loadReplay: vi.fn(),
  addStateUpdateListener: vi.fn(),
  removeStateUpdateListener: vi.fn(),
};

vi.mock("@src/client/GameClient", () => ({
  GameClient: vi.fn().mockImplementation(() => mockGameClient),
}));

vi.mock("@src/renderer/Renderer", () => ({
  Renderer: vi.fn().mockImplementation(() => ({
    render: vi.fn(),
    destroy: vi.fn(),
    setCellSize: vi.fn(),
    setUnitStyle: vi.fn(),
    setOverlay: vi.fn(),
    getCellCoordinates: vi.fn().mockReturnValue({ x: 0, y: 0 }),
  })),
}));

vi.mock("@src/renderer/ThemeManager", () => {
  const mockInstance = {
    init: vi.fn().mockResolvedValue(undefined),
    setTheme: vi.fn(),
    getAssetUrl: vi.fn().mockReturnValue("mock-url"),
    getColor: vi.fn().mockReturnValue("#000"),
    getIconUrl: vi.fn().mockReturnValue("mock-icon-url"),
    getCurrentThemeId: vi.fn().mockReturnValue("default"),
    applyTheme: vi.fn(),
  };
  const mockConstructor = vi.fn().mockImplementation(() => mockInstance);
  
  return {
    ThemeManager: mockConstructor,
  };
});

vi.mock("@src/renderer/visuals/AssetManager", () => {
  const mockInstance = {
    loadSprites: vi.fn(),
    getUnitSprite: vi.fn(),
    getEnemySprite: vi.fn(),
    getMiscSprite: vi.fn(),
    getIcon: vi.fn(),
  };
  const mockConstructor = vi.fn().mockImplementation(() => mockInstance);
  
  return {
    AssetManager: mockConstructor,
  };
});

// Mock CampaignManager
vi.mock("@src/renderer/campaign/CampaignManager", () => {
  const mockInstance = {
    canSpend: vi.fn(function (this: { getState(): { scrap: number } }, amount: number) {
      return this.getState().scrap >= amount;
    }),
    hasRosterSpace: vi.fn(function (this: { getState(): { roster: { status: string }[] } }) {
      return this.getState().roster.filter((s) => s.status !== "Dead").length < 12;
    }),
    getLoadResult: vi.fn(() => ({ status: "empty" })),
    getState: vi.fn().mockReturnValue(null),
    selectNode: vi.fn(() => true),
    canEnterNode: vi.fn(() => true),
    getStorage: vi.fn().mockReturnValue({
        getCloudSync: vi.fn().mockReturnValue({
            initialize: vi.fn().mockResolvedValue(undefined),
            setEnabled: vi.fn(),
        }),
        load: vi.fn(),
    }),
    getSyncStatus: vi.fn().mockReturnValue("local-only"),
    addChangeListener: vi.fn(),
    removeChangeListener: vi.fn(),
    load: vi.fn(),
    save: vi.fn(),
    assignEquipment: vi.fn(),
    reconcileMission: vi.fn(),
    startNewCampaign: vi.fn(),
  };
  const mockConstructor = vi.fn().mockImplementation(() => mockInstance);
  
  return {
    CampaignManager: mockConstructor,
  };
});

vi.useFakeTimers();

describe("Replay Button Flow Integration", () => {
  let app: GameApp;

  beforeEach(async () => {
    vi.clearAllMocks();

    // Mock ResizeObserver
    global.ResizeObserver = vi.fn().mockImplementation(() => ({
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    }));

    document.body.innerHTML = `
      <div id="app">
        <div id="screen-main-menu" class="screen">
          <button id="btn-menu-custom">Custom Mission</button>
        </div>
        <div id="screen-campaign-shell" style="display:none">
            <div id="campaign-shell-content">
                <div id="screen-campaign" style="display:none"></div>
                <div id="screen-equipment" style="display:none"></div>
                <div id="screen-statistics" style="display:none"></div>
                <div id="screen-engineering" style="display:none"></div>
                <div id="screen-settings" style="display:none"></div>
            </div>
            <div id="campaign-shell-top-bar"></div>
            <div id="campaign-shell-footer"></div>
        </div>
        <div id="screen-mission-setup" style="display:none">
            <button id="btn-launch-mission">Launch</button>
            <select id="map-generator-type"><option value="DenseShip">Dense</option></select>
            <select id="mission-type"><option value="Default">Default</option></select>
            <input type="checkbox" id="toggle-fog-of-war" checked />
            <input type="checkbox" id="toggle-debug-overlay" />
            <input type="checkbox" id="toggle-los-overlay" />
            <input type="checkbox" id="toggle-agent-control" checked />
            <input type="checkbox" id="toggle-manual-deployment" />
            <input type="checkbox" id="toggle-allow-tactical-pause" checked />
            <input type="number" id="map-width" value="10" />
            <input type="number" id="map-height" value="10" />
            <input type="number" id="map-spawn-points" value="3" />
            <input type="range" id="map-starting-threat" value="0" />
            <input type="range" id="map-base-enemies" value="3" />
            <input type="range" id="map-enemy-growth" value="1" />
            <div id="unit-style-preview"></div>
            <div id="squad-builder"></div>
        </div>
        <div id="screen-mission" class="screen" style="display:none">
            <div id="right-panel"></div>
        </div>
        <div id="screen-debrief" class="screen" style="display:none"></div>
        <div id="screen-campaign-summary" style="display:none"></div>
        <div id="keyboard-help-overlay" style="display:none"></div>
      </div>
    `;

    vi.resetModules();
    const { bootstrap } = await import("@src/renderer/main");
    app = await bootstrap();
    document.dispatchEvent(new Event("DOMContentLoaded"));
  });

  it("should show Replay Mission button in custom mode and play the replay again when clicked", async () => {
    // 1. Start custom mission
    const btnCustom = document.getElementById("btn-menu-custom");
    btnCustom?.click();
    await vi.advanceTimersByTimeAsync(50);

    expect(document.getElementById("screen-mission-setup")?.style.display).toBe("flex");

    // 2. Launch
    document.getElementById("btn-launch-mission")?.click();
    await vi.advanceTimersByTimeAsync(50);

    // 3. Complete mission
    if (stateUpdateCallback) {
      stateUpdateCallback({
        t: 1000,
        status: "Won",
        objectives: [{ state: "Completed" }],
        units: [{ hp: 100, maxHp: 100, tacticalNumber: 1, name: "S1", id: "s1", kills: 5, state: 0 }],
        stats: { aliensKilled: 5, casualties: 0, scrapGained: 50 },
        map: { width: 10, height: 10, cells: [] },
        settings: {},
      });
    }
    await vi.advanceTimersByTimeAsync(100);

    expect(document.getElementById("screen-debrief")?.style.display).toBe("flex");

    // 4. Verify Replay Mission button is present
    const allButtons = Array.from(document.querySelectorAll("button"));
    const replayBtn = allButtons.find(
      (b) => b.textContent?.includes("Analyze Tactical Feed"),
    ) as HTMLElement;
    if (!replayBtn) {
        console.log("Available buttons:", allButtons.map(b => b.textContent));
    }
    expect(replayBtn).toBeTruthy();

    // 5. Click Replay
    replayBtn.click();
    await vi.advanceTimersByTimeAsync(100);

    // The replay starts over on the debrief; no new mission is begun
    expect(mockGameClient.seek).toHaveBeenCalledWith(0);
    expect(mockGameClient.init).toHaveBeenCalledTimes(1);
    expect(document.getElementById("screen-debrief")?.style.display).toBe("flex");
  });
});
