/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TutorialManager } from "../../../src/renderer/controllers/TutorialManager";
import { setLocale } from "../../../src/renderer/i18n";
import { GameState, MissionType } from "../../../src/shared/types";

describe("Tutorial Resilience Regression (TutorialManager)", () => {
  let gameClient: any;
  let onMessage: any;
  let manager: TutorialManager;

  beforeEach(() => {
    setLocale("en-corporate");
    gameClient = {
      addStateUpdateListener: vi.fn(),
      removeStateUpdateListener: vi.fn(),
    };
    onMessage = vi.fn().mockImplementation((msg, cb) => {
      if (cb) cb();
    });
    const campaignManager = {
      getState: vi.fn().mockReturnValue({ history: [] }),
    };
    const menuController = {
      menuState: "ACTION_SELECT",
      pendingAction: null,
    };
    manager = new TutorialManager({
      gameClient: gameClient,
      campaignManager: campaignManager as any,
      menuController: menuController as any,
      onMessage: onMessage,
      getRenderer: () => null
    });
    
    localStorage.clear();
    
    document.body.innerHTML = `
      <div id="tutorial-directive" class="tutorial-directive-container">
          <span id="tutorial-directive-text"></span>
      </div>
    `;
  });

  const createBaseState = (): GameState => ({
    t: 0,
    seed: 123,
    missionType: MissionType.Prologue,
    status: "Playing",
    map: { width: 10, height: 10, cells: [] } as any,
    units: [{ id: "u1", pos: { x: 1, y: 1 }, hp: 100, maxHp: 100, engagementPolicy: "ENGAGE" } as any],
    enemies: [],
    visibleCells: ["1,1"],
    discoveredCells: ["1,1"],
    objectives: [],
    stats: { threatLevel: 0, aliensKilled: 0, elitesKilled: 0, scrapGained: 0, casualties: 0, prologueRescues: 0 },
    settings: { isPaused: false, timeScale: 1.0 } as any,
    squadInventory: {},
    loot: [],
    mines: [],
    turrets: [],
  });

  it("should skip steps whose conditions are already met on enter (Recursive Skip)", () => {
    manager.enable();
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];

    // Initialize - capture initial position at {1,1}
    listener(state);
    expect(manager.getCurrentStepId()).toBe("observe");

    // Move past Step 0 (observe) 
    state.units[0].pos = { x: 5, y: 1 };
    
    // BUT ALSO meet Step 2 (pause) and Step 3 (doors)
    // Step 1 (ui_tour) is forceDisplay, so we need to meet its condition to move past it.
    // ui_tour timer starts when we ENTER Step 1.
    state.t = 200; 
    state.settings.isPaused = true; // Step 2 met
    state.map.doors = [{ id: "d1", state: "Open" } as any]; // Step 3 met

    listener(state); // Advances Step 0 -> Step 1 (ui_tour)
    expect(manager.getCurrentStepId()).toBe("ui_tour");

    state.t = 400; // Step 1 now met (400 - 200 > 100)
    listener(state); // Advances Step 1 -> Step 2 -> Step 3 -> Step 4 (combat)
    // Step 1 was met, so it advances. 
    // enterStep(2) sees Step 2 is met, calls advanceStep(3).
    // enterStep(3) sees Step 3 is met, calls advanceStep(4).
    // enterStep(4) sees Step 4 is NOT met, stays.
    
    expect(manager.getCurrentStepId()).toBe("combat");
  });

  it("should jump forward to the latest met condition (Global Forward-Completion)", () => {
    manager.enable();
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];

    // Initialize - capture initial position at {1,1}
    listener(state);
    expect(manager.getCurrentStepId()).toBe("observe");

    // Move to Step 4 (combat) normally
    state.units[0].pos = { x: 5, y: 1 };
    state.t = 200;
    state.settings.isPaused = true;
    state.map.doors = [{ id: "d1", state: "Open" } as any];
    
    listener(state); // Advances to Step 1
    state.t = 400; // Meet ui_tour
    listener(state); // Advances to Step 4
    expect(manager.getCurrentStepId()).toBe("combat");

    // Now at Step 4 (combat).
    // Step 4 is NOT MET (no enemy took damage).
    // Step 5 (engagement_ignore) is NOT MET (policy is ENGAGE).
    // Step 6 (engagement_engage) IS MET (policy is ENGAGE and we mock one kill).
    state.stats.aliensKilled = 1;
    
    listener(state);

    // Should jump to Step 7 (move)
    expect(manager.getCurrentStepId()).toBe("move");
  });

  it("should NOT jump past a forceDisplay step", () => {
    manager.enable();
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];

    // Initialize
    listener(state);
    expect(manager.getCurrentStepId()).toBe("observe");

    // Step 1 (ui_tour) is forceDisplay: true.
    // Step 2 (pause) is met.
    state.settings.isPaused = true;
    
    listener(state);

    // Should NOT jump to 'doors' (step 3) because it would have to skip 'ui_tour' which is forceDisplay.
    expect(manager.getCurrentStepId()).toBe("observe");
  });

  it("should jump TO a forceDisplay step if previous steps are met/skippable", () => {
    manager.enable();
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];

    // Initialize
    listener(state);
    
    // Step 0 (observe) is met.
    state.units[0].pos = { x: 5, y: 1 };
    
    listener(state);

    // Should be at step 1 (ui_tour) because it skipped 0 but 1 is forceDisplay.
    expect(manager.getCurrentStepId()).toBe("ui_tour");
  });
});
