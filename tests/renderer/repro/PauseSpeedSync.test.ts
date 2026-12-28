/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { UIOrchestrator } from "@src/renderer/app/UIOrchestrator";
import { HUDManager } from "@src/renderer/ui/HUDManager";
import { GameClient } from "@src/client/GameClient";
import { ModalService } from "@src/renderer/ui/ModalService";
import { TimeUtility } from "@src/renderer/TimeUtility";
import { GameState, MissionType } from "@src/shared/types";

describe("Pause and Speed Synchronization Repro", () => {
  let uiOrchestrator: UIOrchestrator;
  let mockGameClient: any;
  let mockModalService: any;

  beforeEach(() => {
    vi.clearAllMocks();

    // Mock GameClient
    let isPaused = false;
    let timeScale = 1.0;

    mockGameClient = {
  freezeForDialog: vi.fn(), unfreezeFromDialog: vi.fn(),
      getIsPaused: vi.fn(() => isPaused),
      getTimeScale: vi.fn(() => (isPaused ? 0.1 : timeScale)),
      getTargetScale: vi.fn(() => timeScale),
      setTimeScale: vi.fn((s: number) => {
        timeScale = s;
      }),
      queryState: vi.fn(),
      pause: vi.fn(() => {
        isPaused = true;
      }),
      resume: vi.fn(() => {
        isPaused = false;
      }),
      togglePause: vi.fn(() => {
          if (isPaused) isPaused = false;
          else isPaused = true;
      })
    };

    mockModalService = {
      alert: vi.fn(),
    };

    // Setup DOM with standardized IDs from index.html
    document.body.innerHTML = `
      <div id="top-bar">
        <div id="speed-control" data-bind-visibility="settings" data-bind-transform="speedVisibility">
          <button id="btn-pause-toggle" data-bind-text="settings.isPaused" data-bind-transform="pauseText">Pause</button>
          <input type="range" id="game-speed" min="0" max="100" value="50" data-bind-value="settings.targetTimeScale" data-bind-transform="speedSlider" data-bind-min="settings.allowTacticalPause|minSpeedValue" />
          <span id="speed-value" data-bind-text="settings" data-bind-transform="speedText">1.0x</span>
        </div>
      </div>
    `;

    uiOrchestrator = new UIOrchestrator({
      gameClient: mockGameClient as unknown as GameClient,
      modalService: mockModalService as unknown as ModalService,
      getCurrentGameState: () => null,
    });
  });

  it("Reproduction: Failure to unpause via UI (togglePause uses setTimeScale(1.0) instead of resume())", () => {
    // 1. Manually pause the game client
    mockGameClient.pause();
    expect(mockGameClient.getIsPaused()).toBe(true);

    // 2. Trigger UI togglePause
    uiOrchestrator.togglePause();

    // 3. EXPECTATION: Game should be resumed using authoritative resume/togglePause methods.
    // This will FAIL because currently UIOrchestrator calls setTimeScale(1.0) which doesn't clear isPaused.
    expect(mockGameClient.getIsPaused()).toBe(false);
  });

  it("Reproduction: Incorrect speed slider mapping (ID mismatch)", () => {
    const hudManager = new HUDManager({
      menuController: null as any,
      tutorialManager: { getCurrentStepId: () => null } as any,
      onUnitClick: () => {},
      onAbortMission: () => {},
      onMenuInput: () => {},
      onCopyWorldState: () => {},
      onForceWin: () => {},
      onForceLose: () => {},
      onStartMission: () => {},
      onDeployUnit: () => {}
    });
    const slider = document.getElementById("game-speed") as HTMLInputElement;
    
    // 1. Mission state with 2.0x speed
    const state: GameState = {
      t: 100,
      status: "Playing",
      missionType: MissionType.Default,
      stats: { threatLevel: 0, aliensKilled: 0, elitesKilled: 0, scrapGained: 0, casualties: 0 },
      settings: { isPaused: false, timeScale: 2.0, targetTimeScale: 2.0, allowTacticalPause: true },
      units: [], enemies: [], visibleCells: [], discoveredCells: [], objectives: [], squadInventory: {}, loot: [], mines: [], turrets: [], map: { width: 10, height: 10, cells: [] }
    } as any;
    
    // 2. Update HUD
    hudManager.update(state, null);
    
    // 3. EXPECTATION: Slider value should be updated based on the 2.0x scale.
    expect(slider.value).not.toBe("50"); 
    expect(slider.value).toBe(TimeUtility.scaleToSlider(2.0).toString());
  });

  it("Reproduction: Slider input sets raw value instead of logarithmic scale", () => {
    // Note: We use the existing 'game-speed' ID which we'll fix in implementation
    // For now we mock the binding to simulate the current behavior
    uiOrchestrator.setupAdditionalUIBindings();

    const speedSlider = document.getElementById("game-speed") as HTMLInputElement;
    
    // 1. User moves slider to 75 (which should map to ~3.16x logarithmic)
    speedSlider.value = "75";
    speedSlider.dispatchEvent(new Event("input", { bubbles: true }));

    // 2. EXPECTATION: GameClient.setTimeScale should be called with ~3.16, not 75.
    // This will FAIL because currently it passes parseFloat(slider.value) directly.
    const lastCall = vi.mocked(mockGameClient.setTimeScale).mock.calls.at(-1);
    const valueSent = lastCall ? lastCall[0] : 0;
    
    expect(valueSent).toBeLessThan(11); // 75 is way out of bounds and clearly wrong
    expect(Math.abs(valueSent - 3.16)).toBeLessThan(0.1);
  });

  it("Reproduction: Speed slider desynchronization at mission start (HUDManager missing authoritative sync)", () => {
    const hudManager = new HUDManager({
      menuController: null as any,
      tutorialManager: { getCurrentStepId: () => null } as any,
      onUnitClick: () => {},
      onAbortMission: () => {},
      onMenuInput: () => {},
      onCopyWorldState: () => {},
      onForceWin: () => {},
      onForceLose: () => {},
      onStartMission: () => {},
      onDeployUnit: () => {}
    });

    const speedSlider = document.getElementById("game-speed") as HTMLInputElement;
    speedSlider.value = "50"; // Default

    const stateWithHighSpeed: GameState = {
      t: 100,
      status: "Playing",
      missionType: MissionType.Default,
      stats: { threatLevel: 0, aliensKilled: 0, elitesKilled: 0, scrapGained: 0, casualties: 0 },
      settings: { isPaused: false, timeScale: 2.0, targetTimeScale: 2.0, allowTacticalPause: true },
      units: [], enemies: [], visibleCells: [], discoveredCells: [], objectives: [], squadInventory: {}, loot: [], mines: [], turrets: [], map: { width: 10, height: 10, cells: [] }
    } as any;

    // 1. Mission starts with 2.0x speed.
    hudManager.update(stateWithHighSpeed, null);

    // 2. EXPECTATION: Slider should move to reflect 2.0x (approx 65 on logarithmic scale).
    // This will FAIL because currently HUDManager doesn't update the slider value from state.
    expect(speedSlider.value).not.toBe("50");
    expect(speedSlider.value).toBe(TimeUtility.scaleToSlider(2.0).toString());
  });

  it("Reproduction: Speed slider should reflect targetTimeScale even when paused", () => {
    const hudManager = new HUDManager({
      menuController: null as any,
      tutorialManager: { getCurrentStepId: () => null } as any,
      onUnitClick: () => {},
      onAbortMission: () => {},
      onMenuInput: () => {},
      onCopyWorldState: () => {},
      onForceWin: () => {},
      onForceLose: () => {},
      onStartMission: () => {},
      onDeployUnit: () => {}
    });

    const speedSlider = document.getElementById("game-speed") as HTMLInputElement;
    speedSlider.value = "50"; // Default

    const statePausedWithHighTarget: GameState = {
      t: 100,
      status: "Playing",
      missionType: MissionType.Default,
      stats: { threatLevel: 0, aliensKilled: 0, elitesKilled: 0, scrapGained: 0, casualties: 0 },
      settings: { 
        isPaused: true, 
        timeScale: 0.1, // Active Pause
        targetTimeScale: 2.0, 
        allowTacticalPause: true 
      },
      units: [], enemies: [], visibleCells: [], discoveredCells: [], objectives: [], squadInventory: {}, loot: [], mines: [], turrets: [], map: { width: 10, height: 10, cells: [] }
    } as any;

    // 1. Mission is paused but target speed is 2.0x.
    hudManager.update(statePausedWithHighTarget, null);

    // 2. EXPECTATION: Slider should move to reflect 2.0x (target), NOT 0.1x (current effective).
    // This will currently FAIL if HUDManager uses timeScale for slider sync.
    expect(speedSlider.value).toBe(TimeUtility.scaleToSlider(2.0).toString());
  });

  it("Reproduction: Progressive UI Visibility (Deployment, Prologue, Hostile Contact)", () => {
    // Clear body to avoid duplicate IDs from beforeEach
    document.body.innerHTML = `
      <div id="top-threat-container" data-bind-visibility="stats" data-bind-transform="threatVisibility" data-bind-class="missionType|threatDimmed"></div>
      <div id="speed-control" data-bind-visibility="settings" data-bind-transform="speedVisibility" data-bind-class="missionType|speedDimmed"></div>
      <div id="soldier-panel" data-bind-class="missionType|soldierPanelDimmed"></div>
      <div id="right-panel" data-bind-class="missionType|rightPanelDimmed"></div>
    `;

    const mockMenuController = {
        getRenderableState: vi.fn(() => ({ title: "Actions", options: [] }))
    };

    let step = "observe";
    const hudManager = new HUDManager({
      menuController: mockMenuController as any,
      tutorialManager: { getCurrentStepId: () => step } as any,
      onUnitClick: () => {},
      onAbortMission: () => {},
      onMenuInput: () => {},
      onCopyWorldState: () => {},
      onForceWin: () => {},
      onForceLose: () => {},
      onStartMission: () => {},
      onDeployUnit: () => {}
    });

    const threatContainer = document.getElementById("top-threat-container") as HTMLElement;
    const speedControl = document.getElementById("speed-control") as HTMLElement;

    const baseState: GameState = {
      t: 1000,
      status: "Playing",
      missionType: MissionType.Default,
      stats: { threatLevel: 0, aliensKilled: 0, elitesKilled: 0, scrapGained: 0, casualties: 0 },
      settings: { isPaused: false, timeScale: 1.0, targetTimeScale: 1.0, allowTacticalPause: true },
      units: [], enemies: [], visibleCells: [], discoveredCells: [], objectives: [], squadInventory: {}, loot: [], mines: [], turrets: [], map: { width: 10, height: 10, cells: [] }
    } as any;

    // 1. Deployment: All hidden
    hudManager.update({ ...baseState, status: "Deployment" }, null);
    expect(threatContainer.style.visibility).toBe("hidden");
    expect(speedControl.style.visibility).toBe("hidden");

    // 2. Mission 1 (Prologue), No Contact: Speed/Pause visible but dimmed, Threat visible but dimmed
    hudManager.update({ ...baseState, missionType: MissionType.Prologue, stats: { ...baseState.stats, threatLevel: 0 } }, null);
    expect(speedControl.style.visibility).toBe("visible");
    expect(threatContainer.style.visibility).toBe("visible");
    expect(speedControl.classList.contains("tutorial-dimmed")).toBe(true);
    expect(threatContainer.classList.contains("tutorial-dimmed")).toBe(true);

    // 3. Mission 1 (Prologue), Hostile Contact (Threat > 1): Threat undims
    hudManager.update({ ...baseState, missionType: MissionType.Prologue, stats: { ...baseState.stats, threatLevel: 5 } }, null);
    expect(threatContainer.style.visibility).toBe("visible");
    expect(threatContainer.classList.contains("tutorial-dimmed")).toBe(false);
    expect(speedControl.classList.contains("tutorial-dimmed")).toBe(true);
    // From the step that asks for the Pause button on, it is at full strength.
    step = "pause";
    hudManager.update({ ...baseState, missionType: MissionType.Prologue, stats: { ...baseState.stats, threatLevel: 6 } }, null);
    expect(speedControl.classList.contains("tutorial-dimmed")).toBe(false);

    // 4. Mission 1 (Prologue), Hostile Contact (Aliens Killed): Threat undims
    hudManager.update({ ...baseState, missionType: MissionType.Prologue, stats: { ...baseState.stats, aliensKilled: 1, threatLevel: 0 } }, null);
    expect(threatContainer.classList.contains("tutorial-dimmed")).toBe(false);

    // 5. Standard Mission: Everything visible and NOT dimmed
    hudManager.update({ ...baseState, missionType: MissionType.Default }, null);
    expect(speedControl.style.visibility).toBe("visible");
    expect(threatContainer.style.visibility).toBe("visible");
    expect(speedControl.classList.contains("tutorial-dimmed")).toBe(false);
    expect(threatContainer.classList.contains("tutorial-dimmed")).toBe(false);
  });
});
