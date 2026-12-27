import { describe, it, expect } from "vitest";
import { MissionTrace } from "@src/harness/MissionTrace";
import { UnitState } from "@src/shared/types";
import type { GameState } from "@src/shared/types";

function state(t: number, extra: object): GameState {
  return { t, enemies: [], units: [], objectives: [], ...extra } as GameState;
}

const soldier = (id: string, dead = false, carried?: string) => ({
  id,
  archetypeId: "assault",
  hp: dead ? 0 : 100,
  state: dead ? UnitState.Dead : UnitState.Idle,
  carriedObjectiveId: carried,
});

describe("MissionTrace (voidlock-s803n)", () => {
  it("counts the dead from the moment everything is in hand", () => {
    const objectives = [
      { id: "one", kind: "Recover", state: "Pending" },
      { id: "two", kind: "Recover", state: "Completed" },
    ];
    const enemy = { id: "e1", type: "xeno-mite", hp: 10 };
    const trace = new MissionTrace();
    trace.observe(
      state(1000, {
        objectives,
        units: [soldier("a"), soldier("b", true)],
        enemies: [enemy],
      }),
    );
    expect(trace.data(null).progress).toBe("some");
    trace.observe(
      state(31000, {
        objectives,
        units: [soldier("a", false, "one"), soldier("b", true)],
        enemies: [enemy],
      }),
    );
    const end = state(40000, {
      objectives,
      units: [soldier("a", true), soldier("b", true)],
    });
    trace.observe(end);
    expect(trace.data(end)).toEqual({
      progress: "all",
      deadOnWalk: 1,
      aliveAt: [1, null, null, null],
      spawned: { "xeno-mite": 1 },
    });
  });
});
