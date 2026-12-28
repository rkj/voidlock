/**
 * @vitest-environment jsdom
 */
/**
 * voidlock-5qwjj: a player who took long over the Pause step found the tutorial
 * stuck. The soldier, hurt, held its own fire; that counted as the Ignore
 * lesson, and the alien then waited forever for an Ignore order never asked for.
 *
 * The real prologue runs here under the real tutorial, with a player who does
 * nothing for 100 seconds at every step before doing what is asked.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { TutorialManager } from "@src/renderer/controllers/TutorialManager";
import type { CoreEngine } from "@src/engine/CoreEngine";
import { CommandType, type Command, type GameState } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";
import { asLootId } from "@src/shared/types/ids";
import { PROLOGUE_SOLDIER, startPrologue } from "@tests/helpers/PrologueFactory";

const TICK = 50;
const ID = PROLOGUE_SOLDIER;

/** The mission, the tutorial over it, and what the client does between them. */
function tutorial(seed: number) {
  const engine: CoreEngine = startPrologue(seed);
  let paused = false;
  let listener: (state: GameState) => void = () => undefined;
  const manager = new TutorialManager({
    gameClient: {
      addStateUpdateListener: (cb: (state: GameState) => void) => {
        listener = cb;
      },
      removeStateUpdateListener: vi.fn(),
      getIsPaused: () => paused,
      freezeForDialog: vi.fn(),
      unfreezeAfterDialog: vi.fn(),
    } as never,
    campaignManager: { getState: () => ({ history: [] }) } as never,
    menuController: { menuState: "ACTION_SELECT", reset: vi.fn(), pendingAction: null } as never,
    // Every message is read and closed at once.
    onMessage: (_message, closed) => closed?.(),
    getRenderer: () => null,
  });
  manager.enable();

  const tick = () => {
    // A paused mission runs at a tenth of its speed.
    engine.update(paused ? TICK / 10 : TICK);
    const state = engine.getState();
    listener({ ...state, settings: { ...state.settings, isPaused: paused } });
    vi.advanceTimersByTime(TICK);
  };
  const wait = (seconds: number) => {
    for (let i = 0; i < (seconds * 1000) / TICK; i++) tick();
  };
  const until = (step: string | null, seconds = 60) => {
    for (let i = 0; i < (seconds * 1000) / TICK; i++) {
      if (manager.getCurrentStepId() === step) return;
      tick();
    }
    expect(manager.getCurrentStepId()).toBe(step);
  };
  const order = (command: Command) => {
    engine.applyCommand(command);
    manager.noteOrder(command);
  };
  return {
    engine,
    manager,
    wait,
    until,
    order,
    pause: (value: boolean) => {
      paused = value;
    },
  };
}

const engagement = (mode: "IGNORE" | "ENGAGE"): Command => ({
  type: CommandType.SET_ENGAGEMENT,
  unitIds: [ID],
  mode,
});

describe("voidlock-5qwjj: the tutorial of a slow player", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([1, 2, 3])(
    "seed %i: every step waits for its order and takes it",
    (seed) => {
      const t = tutorial(seed);
      /** The step stays as it is, however long the player takes. */
      const dawdleAt = (step: string) => {
        t.until(step);
        t.wait(100);
        expect(t.manager.getCurrentStepId()).toBe(step);
      };

      dawdleAt("pause");
      t.pause(true);

      // Closing the tour brings the Ignore lesson, which only the player ends.
      dawdleAt("engagement_ignore");
      t.pause(false);
      t.wait(100);
      expect(t.manager.getCurrentStepId()).toBe("engagement_ignore");
      t.order(engagement("IGNORE"));

      t.until("resume");
      t.pause(false);

      dawdleAt("engagement_engage");
      t.order(engagement("ENGAGE"));

      dawdleAt("move");
      const disk = t.engine.getState().objectives[0].targetCell!;
      t.order({ type: CommandType.MOVE_TO, unitIds: [ID], target: cellCenter(disk) });

      dawdleAt("pickup");
      t.order({ type: CommandType.PICKUP, unitIds: [ID], lootId: asLootId("obj-main") });

      dawdleAt("extract");
      t.order({ type: CommandType.EXTRACT, unitIds: [ID] });
      t.until(null);
      expect(t.engine.getState().status).toBe("Won");
    },
    120_000,
  );

  it("does not take the soldier's own holding of fire for the Ignore lesson", () => {
    const t = tutorial(1);
    t.until("pause");
    t.pause(true);
    t.until("engagement_ignore");
    const soldier = t.engine.getState().units[0];
    const own = { ...soldier, engagementPolicy: "IGNORE" as const, engagementPolicySource: "Autonomous" as const };
    const state = { ...t.engine.getState(), units: [own] };
    expect(t.manager.checkEngagementIgnore(state)).toBe(false);
    // The player's order still counts while the soldier holds fire on its own.
    const ordered = { ...own, heldPolicy: { policy: "IGNORE" as const, source: "Manual" as const } };
    expect(t.manager.checkEngagementIgnore({ ...state, units: [ordered] })).toBe(true);
  });

  it("does not let a soldier that wandered into the objective room end the Move lesson", () => {
    const t = tutorial(1);
    t.until("pause");
    t.pause(true);
    t.until("engagement_ignore");
    t.order(engagement("IGNORE"));
    t.until("resume");
    t.pause(false);
    t.until("engagement_engage");
    t.order(engagement("ENGAGE"));
    t.until("move");
    const state = t.engine.getState();
    const disk = state.objectives[0].targetCell!;
    const there = { ...state.units[0], pos: cellCenter(disk) };
    expect(t.manager.checkSentToObjectiveRoom({ ...state, units: [there] })).toBe(false);
    t.manager.noteOrder({ type: CommandType.MOVE_TO, unitIds: [ID], target: cellCenter(disk) });
    expect(t.manager.checkSentToObjectiveRoom({ ...state, units: [there] })).toBe(true);
  });
});
