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

    // Meet observe and doors at once, with the player already paused.
    state.units[0].pos = { x: 5, y: 1 };
    state.settings.isPaused = true;
    state.map.doors = [{ id: "d1", state: "Open" } as any];
    listener(state);
    expect(manager.getCurrentStepId()).toBe("combat");

    // A mission already paused has no pause left to teach.
    state.stats.aliensKilled = 1;
    listener(state);
    expect(manager.getCurrentStepId()).toBe("engagement_ignore");
  });

  it("should jump forward to the latest met condition (Global Forward-Completion)", () => {
    manager.enable();
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];

    // Initialize - capture initial position at {1,1}
    listener(state);
    expect(manager.getCurrentStepId()).toBe("observe");

    // Observe and doors are met, the pause the player made early counts later.
    state.units[0].pos = { x: 5, y: 1 };
    state.settings.isPaused = true;
    state.map.doors = [{ id: "d1", state: "Open" } as any];
    listener(state);
    expect(manager.getCurrentStepId()).toBe("combat");

    // The kill completes combat, but the orders that follow are player
    // actions and are not jumped over (voidlock-ls3tm).
    state.stats.aliensKilled = 1;
    listener(state);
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

    // The pause (a later step) is met, observe is not.
    state.settings.isPaused = true;
    
    listener(state);

    // Observe stays: nothing is jumped to past a step still to be done.
    expect(manager.getCurrentStepId()).toBe("observe");
  });

  it("should jump TO a forceDisplay step if previous steps are met/skippable", () => {
    // The interface tour is closed by the player: leave it open.
    onMessage.mockImplementation((msg: { id: string }, cb?: () => void) => {
      if (msg.id !== "ui_tour") cb?.();
    });
    manager.enable();
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];
    listener(state);

    state.units[0].pos = { x: 5, y: 1 };
    state.map.doors = [{ id: "d1", state: "Open" } as any];
    listener(state);
    state.stats.aliensKilled = 1;
    state.settings.isPaused = true;
    listener(state);
    listener(state);

    expect(manager.getCurrentStepId()).toBe("ui_tour");
  });

  it("should advance step after timeoutMs", () => {
    vi.useFakeTimers();
    manager.enable();
    const state = createBaseState();
    const listener = gameClient.addStateUpdateListener.mock.calls[0][0];

    listener(state);
    expect(manager.getCurrentStepId()).toBe("observe");

    vi.advanceTimersByTime(30000);
    expect(manager.getCurrentStepId()).toBe("doors");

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
    expect(manager.getCurrentStepId()).toBe("doors");

    // The doors step waits 20s: 5s in, it is still up.
    vi.advanceTimersByTime(5000);
    expect(manager.getCurrentStepId()).toBe("doors");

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
        }),
        expect.any(Function)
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
        expect.objectContaining({ id: "tutorial_failed" }),
        expect.any(Function)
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
