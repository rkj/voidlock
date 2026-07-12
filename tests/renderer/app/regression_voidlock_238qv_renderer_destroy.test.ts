// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MissionCoordinator } from "@src/renderer/app/MissionCoordinator";
import { GameState, MissionType } from "@src/shared/types";

describe("MissionCoordinator Renderer Lifecycle (voidlock-238qv)", () => {
  let mockGameClient: any;
  let mockScreenManager: any;
  let mockMenuController: any;
  let mockCampaignManager: any;
  let mockThemeManager: any;
  let mockAssetManager: any;
  let mockCampaignShell: any;
  let onRendererCreated: any;
  let coordinator: MissionCoordinator;

  beforeEach(() => {
    // Mock HTMLCanvasElement.getContext
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      fillRect: vi.fn(),
      clearRect: vi.fn(),
      getImageData: vi.fn(),
      putImageData: vi.fn(),
      createImageData: vi.fn(),
      setTransform: vi.fn(),
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      arc: vi.fn(),
    });

    // Setup minimal DOM container and canvas
    document.body.innerHTML = `
      <div id="game-container" style="width: 1000px; height: 1000px;"></div>
      <canvas id="game-canvas"></canvas>
      <div id="right-panel"></div>
    `;

    mockGameClient = {
      onStateUpdate: vi.fn(),
      init: vi.fn(),
      stop: vi.fn(),
    };
    mockScreenManager = {
      show: vi.fn(),
    };
    mockMenuController = {
      reset: vi.fn(),
      clearDiscoveryOrder: vi.fn(),
      overlayOptions: [],
    };
    mockCampaignManager = {
      getState: vi.fn(),
      processMissionResult: vi.fn(),
    };
    mockThemeManager = {
      getColor: vi.fn().mockReturnValue("#000000"),
    };
    mockAssetManager = {};
    mockCampaignShell = {
      hide: vi.fn(),
    };
    onRendererCreated = vi.fn();

    coordinator = new MissionCoordinator({
      campaignShell: mockCampaignShell,
      gameClient: mockGameClient,
      screenManager: mockScreenManager,
      menuController: mockMenuController,
      campaignManager: mockCampaignManager,
      themeManager: mockThemeManager,
      assetManager: mockAssetManager,
      onRendererCreated,
    });
  });

  const createBaseState = (status: "Playing" | "Won" | "Lost" = "Playing"): GameState => ({
    t: 100,
    seed: 456,
    missionType: MissionType.Default,
    status,
    map: { width: 10, height: 10, cells: [] } as any,
    units: [],
    enemies: [],
    visibleCells: [],
    discoveredCells: [],
    objectives: [],
    stats: { threatLevel: 0, aliensKilled: 0, elitesKilled: 0, scrapGained: 0, casualties: 0 },
    settings: { isPaused: false } as any,
    squadInventory: {},
    loot: [],
    mines: [],
    turrets: [],
  });

  it("should destroy previous renderer on setupGameClientCallbacks and recreate it on new state update", () => {
    // 1. Initial setup
    const onMissionEnd = vi.fn();
    const updateUI = vi.fn();
    coordinator.setupGameClientCallbacks({}, onMissionEnd, updateUI);

    const onStateUpdateListener = mockGameClient.onStateUpdate.mock.calls[0][0];

    // 2. Trigger first state update - renderer should be created
    const state1 = createBaseState();
    onStateUpdateListener(state1);
    // @ts-ignore
    expect(coordinator.renderer).toBeTruthy();

    // @ts-ignore
    const oldRenderer = coordinator.renderer;
    const destroySpy = vi.spyOn(oldRenderer!, "destroy");

    // 3. Setup callbacks again (as if a new mission is starting)
    coordinator.setupGameClientCallbacks({}, onMissionEnd, updateUI);

    // Verify the previous renderer was destroyed and cleared
    expect(destroySpy).toHaveBeenCalled();
    // @ts-ignore
    expect(coordinator.renderer).toBeNull();

    // 4. Trigger state update of the second mission
    const state2 = createBaseState();
    const onStateUpdateListener2 = mockGameClient.onStateUpdate.mock.calls[1][0];
    onStateUpdateListener2(state2);

    // Verify new renderer created
    // @ts-ignore
    expect(coordinator.renderer).toBeTruthy();
    // @ts-ignore
    expect(coordinator.renderer).not.toBe(oldRenderer);
  });

  it("should destroy renderer on mission complete (Win/Loss)", () => {
    const onMissionEnd = vi.fn();
    const updateUI = vi.fn();
    coordinator.setupGameClientCallbacks({}, onMissionEnd, updateUI);

    const onStateUpdateListener = mockGameClient.onStateUpdate.mock.calls[0][0];

    // Trigger update to create renderer
    const state = createBaseState("Playing");
    onStateUpdateListener(state);
    // @ts-ignore
    expect(coordinator.renderer).toBeTruthy();

    // @ts-ignore
    const renderer = coordinator.renderer;
    const destroySpy = vi.spyOn(renderer!, "destroy");

    // Complete mission (Won)
    const wonState = createBaseState("Won");
    onStateUpdateListener(wonState);

    // Verify it is destroyed
    expect(destroySpy).toHaveBeenCalled();
    // @ts-ignore
    expect(coordinator.renderer).toBeNull();
  });

  it("should destroy renderer on abortMission", () => {
    const onMissionEnd = vi.fn();
    const updateUI = vi.fn();
    coordinator.setupGameClientCallbacks({}, onMissionEnd, updateUI);

    const onStateUpdateListener = mockGameClient.onStateUpdate.mock.calls[0][0];

    // Trigger update to create renderer
    const state = createBaseState("Playing");
    onStateUpdateListener(state);
    // @ts-ignore
    expect(coordinator.renderer).toBeTruthy();

    // @ts-ignore
    const renderer = coordinator.renderer;
    const destroySpy = vi.spyOn(renderer!, "destroy");

    // Abort
    coordinator.abortMission({
      currentGameState: state,
      currentCampaignNode: null,
      currentSeed: 123,
      // @ts-ignore
      currentSquad: { soldiers: [] },
      onAbortResolved: vi.fn(),
    });

    // Verify it is destroyed
    expect(destroySpy).toHaveBeenCalled();
    // @ts-ignore
    expect(coordinator.renderer).toBeNull();
  });
});
