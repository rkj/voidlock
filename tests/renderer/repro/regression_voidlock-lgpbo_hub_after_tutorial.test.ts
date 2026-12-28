/**
 * After the tutorial the hub opened from the sector map stayed locked, with no
 * Authorize, no Back and no map tab (voidlock-lgpbo).
 */
/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { GameApp } from "@src/renderer/app/GameApp";

// Mock dependencies
vi.mock("@package.json", () => ({
  default: { version: "1.0.0" },
}));

vi.mock("@src/client/GameClient", () => ({
  GameClient: vi.fn().mockImplementation(() => ({
    onStateUpdate: vi.fn(),
    queryState: vi.fn(),
    addStateUpdateListener: vi.fn(),
    removeStateUpdateListener: vi.fn(),
    init: vi.fn(), pause: vi.fn(), resume: vi.fn(),
    stop: vi.fn(),
    freezeForDialog: vi.fn(), unfreezeAfterDialog: vi.fn(),
    getIsPaused: vi.fn().mockReturnValue(false),
    getTargetScale: vi.fn().mockReturnValue(1.0),
    setTimeScale: vi.fn(),
    getTimeScale: vi.fn().mockReturnValue(1.0),
  })),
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

const mockModalService = {
  alert: vi.fn().mockResolvedValue(undefined),
  confirm: vi.fn().mockResolvedValue(true),
  show: vi.fn().mockResolvedValue(undefined),
};

vi.mock("@src/renderer/ui/ModalService", () => ({
  ModalService: vi.fn().mockImplementation(() => mockModalService),
}));

// Mock CampaignManager
let mockCampaignState: any = null;

vi.mock("@src/renderer/campaign/CampaignManager", () => {
  const mockInstance = {
    canSpend: vi.fn(function (this: { getState(): { scrap: number } }, amount: number) {
      return this.getState().scrap >= amount;
    }),
    hasRosterSpace: vi.fn(function (this: { getState(): { roster: { status: string }[] } }) {
      return this.getState().roster.filter((s) => s.status !== "Dead").length < 12;
    }),
    getLoadResult: vi.fn(() => ({ status: "empty" })),
    getState: vi.fn(() => mockCampaignState),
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

describe("voidlock-lgpbo: the hub after the tutorial", () => {
  let app: GameApp;

  async function open(HISTORY: unknown[]) {
    mockCampaignState = {
      status: "Active",
      nodes: [
          { id: "n1", type: "Combat", status: "Accessible", rank: 0, difficulty: 1, mapSeed: 1, connections: [], position: {x:0, y:0}, bonusLootCount: 0 }
      ],
      roster: [
          { id: "s1", name: "Soldier 1", archetypeId: "scout", status: "Healthy", level: 1, hp: 100, maxHp: 100, xp: 0, kills: 0, missions: 1, recoveryTime: 0, soldierAim: 80, equipment: { rightHand: "pistol", leftHand: undefined, body: undefined, feet: undefined } },
          { id: "s2", name: "Soldier 2", archetypeId: "scout", status: "Healthy", level: 1, hp: 100, maxHp: 100, xp: 0, kills: 0, missions: 1, recoveryTime: 0, soldierAim: 80, equipment: { rightHand: "pistol", leftHand: undefined, body: undefined, feet: undefined } },
          { id: "s3", name: "Soldier 3", archetypeId: "scout", status: "Healthy", level: 1, hp: 100, maxHp: 100, xp: 0, kills: 0, missions: 1, recoveryTime: 0, soldierAim: 80, equipment: { rightHand: "pistol", leftHand: undefined, body: undefined, feet: undefined } }
      ],
      scrap: 100,
      intel: 0,
      currentSector: 1,
      currentNodeId: null,
      history: HISTORY,
      unlockedArchetypes: ["scout"],
      rules: {
        mode: "Preset",
        difficulty: "Standard",
        allowTacticalPause: true,
        mapGeneratorType: "DenseShip",
      },
    };

    document.body.innerHTML = `
      <div id="app">
        <div id="screen-main-menu" class="screen">
          <button id="btn-menu-campaign">Campaign</button>
        </div>
        <div id="screen-campaign-shell" style="display:none">
            <div id="campaign-shell-content">
                <div id="screen-campaign" class="screen" style="display:none"></div>
                <div id="screen-equipment" style="display:none"></div>
                <div id="screen-statistics" style="display:none"></div>
                <div id="screen-engineering" style="display:none"></div>
                <div id="screen-settings" style="display:none"></div>
            </div>
            <div id="campaign-shell-top-bar"></div>
            <div id="campaign-shell-footer"></div>
        </div>
        <div id="screen-mission-setup" style="display:none"></div>
        <div id="screen-mission" style="display:none"></div>
        <div id="screen-debrief" style="display:none"></div>
        <div id="screen-campaign-summary" style="display:none"></div>
        <div id="keyboard-help-overlay" style="display:none"></div>
        <div id="squad-builder" style="display:none"></div>
      </div>
    `;

    vi.resetModules();
    const { ConfigManager } = await import("@src/renderer/ConfigManager");
    // The saved setup still names the tutorial's mission.
    vi.spyOn(ConfigManager, "loadCampaign").mockReturnValue({
      ...ConfigManager.getDefault(),
      missionType: "Prologue",
    });
    const { bootstrap } = await import("@src/renderer/main");
    app = await bootstrap();
    document.dispatchEvent(new Event("DOMContentLoaded"));
  }

  const click = async (selector: string) => {
    document.querySelector<HTMLElement>(selector)!.click();
    await vi.advanceTimersByTimeAsync(50);
  };
  const tabs = () =>
    Array.from(document.querySelectorAll<HTMLElement>(".shell-tab")).map((tab) => tab.dataset.id);

  async function hubFromTheMap(history: unknown[]) {
    await open(history);
    await click("#btn-menu-campaign");
    await click('.shell-tab[data-id="ready-room"]');
    expect(document.getElementById("screen-equipment")!.style.display).toBe("flex");
  }

  it("is unlocked and leads back once the tutorial is behind", async () => {
    // Past the second mission, so that no advisor message lies over the hub.
    await hubFromTheMap([{}, {}, {}]);
    expect(document.querySelector(".locked-store-message")).toBeNull();
    expect(tabs()).toContain("sector-map");
    await click('[data-focus-id="btn-back"]');
    expect(document.getElementById("screen-campaign")!.style.display).toBe("flex");
  });

  const shown = (id: string) => document.getElementById(id)!.style.display === "flex";

  it("opens the mission's ready room, not the map, until the second mission is done (voidlock-db9mu)", async () => {
    await open([{}]);
    await click("#btn-menu-campaign");
    expect(shown("screen-equipment")).toBe(true);
    expect(shown("screen-campaign")).toBe(false);
    expect(tabs()).not.toContain("sector-map");
    expect(document.querySelector('[data-focus-id="btn-launch-mission"]')).not.toBeNull();
  });

  it("has a Back button there, which does not uncover the map (voidlock-hxn2s)", async () => {
    await open([{}]);
    await click("#btn-menu-campaign");
    // The advisor speaks only the first time in a browser.
    document.querySelector<HTMLElement>(".advisor-btn")?.click();
    await vi.advanceTimersByTimeAsync(50);
    await click('[data-focus-id="btn-back"]');
    expect(shown("screen-equipment")).toBe(false);
    expect(shown("screen-campaign")).toBe(false);
    expect(app.registry.screenManager.getCurrentScreen()).toBe("main-menu");
    await click("#btn-menu-campaign");
    expect(shown("screen-equipment")).toBe(true);
  });

  it("fields two for the mission after the tutorial (voidlock-tps6g)", async () => {
    await open([{}]);
    await click("#btn-menu-campaign");
    expect(app.registry.missionSetupManager.currentSquad.soldiers.map((x) => x.id)).toEqual(["s1", "s2"]);
    expect(document.querySelector(".locked-store-message")).not.toBeNull();
    // The survivor stays, slot 2 is the player's, the rest are closed
    // (voidlock-opz7l).
    const slot = (selector: string) => document.querySelector<HTMLElement>(`[data-focus-id="${selector}"]`);
    expect(slot("remove-soldier-0")).toBeNull();
    expect(slot("remove-soldier-1")).not.toBeNull();
    expect(slot("soldier-slot-2")!.classList.contains("disabled")).toBe(true);
    await click('[data-focus-id="remove-soldier-1"]');
    expect(slot("soldier-slot-1")!.classList.contains("disabled")).toBe(false);
    await click('[data-focus-id="soldier-slot-1"]');
    await click('[data-focus-id="roster-s3"]');
    expect(slot("remove-soldier-1")).not.toBeNull();
    expect(slot("soldier-slot-2")!.classList.contains("disabled")).toBe(true);
  });
});
