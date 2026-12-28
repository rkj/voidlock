/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TutorialManager } from "@src/renderer/controllers/TutorialManager";
import { setLocale } from "@src/renderer/i18n";
import { GameState, MissionType } from "@src/shared/types";
import { markCellVisible } from "@src/shared/VisibilityUtils";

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
      reset: vi.fn(),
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

  const createBaseState = (): GameState => {
    const state: GameState = {
    t: 0,
    seed: 123,
    missionType: MissionType.Prologue,
    status: "Playing",
    map: { width: 10, height: 10, cells: [] } as any,
    units: [{ id: "u1", pos: { x: 1, y: 1 }, hp: 100, maxHp: 100, engagementPolicy: "ENGAGE" } as any],
    enemies: [],
    gridState: new Uint8Array(10 * 10),
    objectives: [],
    stats: { threatLevel: 0, aliensKilled: 0, elitesKilled: 0, scrapGained: 0, casualties: 0, prologueRescues: 0 },
    settings: { isPaused: false, timeScale: 1.0 } as any,
    squadInventory: {},
    loot: [],
    mines: [],
    turrets: [],
    };
    markCellVisible(state, 1, 1);
    return state;
  };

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
    listener(state); // Advances Step 1 -> Step 2 (pause)
    // Pausing is a player action: an earlier pause does not count (voidlock-ls3tm).
    expect(manager.getCurrentStepId()).toBe("pause");

    state.settings.isPaused = false;
    listener(state);
    state.settings.isPaused = true;
    listener(state);
    // Step 3 (doors) was already met in the state setup above, so it is skipped.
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
    state.t = 400; // Meet ui_tour condition
    listener(state); // Advances to Step 2 (pause)
    state.settings.isPaused = false;
    listener(state);
    state.settings.isPaused = true;
    listener(state);
    expect(manager.getCurrentStepId()).toBe("combat");

    // Now at Step 4 (combat).
    // Step 4 is NOT MET (no enemy took damage).
    // Step 5 (engagement_ignore) is NOT MET (policy is ENGAGE).
    // Step 6 (engagement_engage) IS MET (policy is ENGAGE and we mock one kill).
    state.stats.aliensKilled = 1;
    
    listener(state);

    // The kill completes combat, but the orders that follow are player
    // actions and are not jumped over (voidlock-ls3tm).
    listener(state);
    expect(manager.getCurrentStepId()).toBe("engagement_ignore");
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

  it("should advance step after timeoutMs", () => {
    vi.useFakeTimers();
    manager.enable();
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];

    listener(state);
    expect(manager.getCurrentStepId()).toBe("observe");

    // Fast-forward - should advance to ui_tour
    vi.advanceTimersByTime(30000);
    expect(manager.getCurrentStepId()).toBe("ui_tour");

    vi.useRealTimers();
  });

  it("should clear timer on manual advanceStep", () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(window, "clearTimeout");
    manager.enable();
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];

    listener(state);
    expect(manager.getCurrentStepId()).toBe("observe");

    // Manually meet condition
    state.units[0].pos = { x: 5, y: 1 };
    listener(state);

    // Timer for Step 0 should be cleared
    expect(spy).toHaveBeenCalled();
    expect(manager.getCurrentStepId()).toBe("ui_tour");

    // Fast-forward 5s - should NOT advance past ui_tour yet (its timeout is 10s)
    vi.advanceTimersByTime(5000);
    expect(manager.getCurrentStepId()).toBe("ui_tour");

    vi.useRealTimers();
  });

  it("should show failure message on integrity failure (all units dead)", () => {
    manager.enable();
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];

    // Start prologue
    listener(state);
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ id: "start" }), expect.any(Function));

    // All units die
    // @ts-ignore
    state.units.forEach(u => u.state = "Dead");
    listener(state);

    expect(onMessage).toHaveBeenLastCalledWith(
        expect.objectContaining({
            id: "tutorial_failed",
            actions: expect.arrayContaining([
                expect.objectContaining({ label: expect.any(String) })
            ])
        })
    );
  });

  it("should show failure message on integrity failure (status Lost)", () => {
    manager.enable();
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];

    // Start prologue
    listener(state);
    
    // Mission lost
    state.status = "Lost";
    listener(state);

    expect(onMessage).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: "tutorial_failed" })
    );
  });

  it("should call onRestart when restart button is clicked", () => {
    const onRestart = vi.fn();
    manager = new TutorialManager({
        gameClient: gameClient,
        campaignManager: { getState: () => ({ history: [] }) } as any,
        menuController: { menuState: "UNIT_SELECT" } as any,
        onMessage: onMessage,
        getRenderer: () => null,
        onRestart: onRestart
    });

    manager.enable();
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];

    listener(state); // start message
    state.status = "Lost";
    listener(state); // failure message

    // Get the message actions from the LAST call
    const calls = onMessage.mock.calls;
    const message = calls[calls.length - 1][0];
    const restartAction = message.actions.find((a: any) => a.onClick);
    
    restartAction.onClick();

    expect(onRestart).toHaveBeenCalled();
    expect(manager.getCurrentStepId()).toBeNull(); // reset() was called
  });
});
