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
    const enemy = { id: "e1", type: "xeno-mite", hp: 10, pos: { x: 0, y: 0 } };
    const trace = new MissionTrace();
    trace.observe(
      state(1000, {
        objectives,
        units: [soldier("a"), soldier("b", true)],
        enemies: [enemy],
        map: { width: 1, height: 1 },
        gridState: new Uint8Array([1]),
      }),
    );
    expect(trace.data(null).progress).toBe("some");
    trace.observe(
      state(31000, {
        objectives,
        units: [soldier("a", false, "one"), soldier("b", true)],
        enemies: [enemy],
        map: { width: 1, height: 1 },
        gridState: new Uint8Array([1]),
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
      firstSpawnMs: { "xeno-mite": 1000 },
      vipRescuedMs: null,
      vipDiedBeforeRescue: false,
      pickupMs: { one: 31000, two: 1000 },
      deliveryMs: {},
      hiveKilledMs: null,
      firstEnemySeenMs: 1000,
      hiveSeenMs: null,
      hiveHurtMs: null,
    });
  });

  it("times pickups, deliveries, the hive and the VIP", () => {
    const item = (state: string) => ({
      id: "artifact-0",
      kind: "Recover",
      state,
      carryRequired: true,
    });
    const hive = (state: string) => ({ id: "hive", kind: "Kill", state });
    const vip = (awaitingRescue: boolean, dead = false) => ({
      ...soldier("vip", dead),
      archetypeId: "vip",
      awaitingRescue,
    });
    const trace = new MissionTrace();
    trace.observe(
      state(2000, {
        objectives: [item("Pending"), hive("Pending")],
        units: [soldier("a", false, "artifact-0"), vip(true)],
      }),
    );
    const end = state(9000, {
      objectives: [item("Completed"), hive("Completed")],
      units: [soldier("a"), vip(false)],
    });
    trace.observe(end);
    expect(trace.data(end)).toMatchObject({
      vipRescuedMs: 9000,
      vipDiedBeforeRescue: false,
      pickupMs: { "artifact-0": 2000 },
      deliveryMs: { "artifact-0": 9000 },
      hiveKilledMs: 9000,
      hiveSeenMs: null,
      hiveHurtMs: null,
    });

    const lost = new MissionTrace();
    const dead = state(1000, { units: [vip(true, true)] });
    lost.observe(dead);
    expect(lost.data(dead).vipDiedBeforeRescue).toBe(true);
  });
});
