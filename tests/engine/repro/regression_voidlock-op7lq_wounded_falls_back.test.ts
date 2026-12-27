import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";
import {
  AIProfile,
  CommandType,
  EnemyType,
  MissionType,
  UnitState,
} from "@src/shared/types";
import type { Unit } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";
import { asUnitId } from "@src/shared/types/ids";
import { mayFetch } from "@src/engine/ai/carryDuty";

// A badly wounded soldier backed away from an alien, explored on alone, met it
// again and backed away again. They now keep to the squad, or leave if there
// is none (docs/spec/ai.md).

const HURT = asUnitId("hurt");
const FIT = asUnitId("fit");

/** A corridor along y 0 with a side branch off the middle. */
function corridor(units: Partial<Unit>[]) {
  const row = Array.from({ length: 14 }, (_, x) => ({ x, y: 0 }));
  const side = [1, 2, 3, 4].map((y) => ({ x: 4, y }));
  const engine = makeEngine({
    map: makeFloorMap(14, 5, {
      cells: [...row, ...side].map((c) => ({ ...c, type: "Floor" as const })),
      spawnPoints: [],
      extraction: { x: 0, y: 0 },
      objectives: [
        { id: "disk", kind: "Recover", targetCell: { x: 13, y: 0 } },
      ],
    }),
    missionType: MissionType.Default,
  });
  engine.clearUnits();
  engine.clearEnemies();
  for (const unit of units) {
    engine.addUnit(
      createMockUnit({ aiProfile: AIProfile.STAND_GROUND, ...unit }),
    );
  }
  return engine;
}

const hurt = (pos: number, more: Partial<Unit> = {}): Partial<Unit> => ({
  id: HURT,
  pos: { x: pos + 0.5, y: 0.5 },
  hp: 10,
  ...more,
});
const fit = (pos: number, more: Partial<Unit> = {}): Partial<Unit> => ({
  id: FIT,
  pos: { x: pos + 0.5, y: 0.5 },
  ...more,
});

type Engine = ReturnType<typeof corridor>;
const unit = (engine: Engine, id: string) =>
  engine.getState().units.find((u) => u.id === id)!;
/** Cells between the two, along the corridor. */
const apart = (engine: Engine) =>
  Math.abs(
    Math.floor(unit(engine, HURT).pos.x) - Math.floor(unit(engine, FIT).pos.x),
  );
const run = (engine: Engine, ticks: number) => {
  for (let i = 0; i < ticks; i++) engine.update(16);
};

describe("voidlock-op7lq: a badly wounded soldier keeps to the squad", () => {
  it("walks back to a squadmate and stays within 2 cells", () => {
    const engine = corridor([hurt(1), fit(10, { aiEnabled: false })]);

    run(engine, 1500);

    expect(apart(engine)).toBeLessThanOrEqual(2);
    expect(unit(engine, HURT).state).toBe(UnitState.Idle);
  });

  it("flees an alien once and keeps firing", () => {
    const engine = corridor([hurt(1), fit(10, { aiEnabled: false })]);
    engine.addEnemy(
      createMockEnemy({
        type: EnemyType.Hive,
        pos: { x: 4.5, y: 3.5 },
        hp: 100_000,
        maxHp: 100_000,
        damage: 0,
        attackRange: 0,
        speed: 0,
      }),
    );

    let flights = 0;
    let fleeing = false;
    let heldFire = false;
    for (let i = 0; i < 3000; i++) {
      engine.update(16);
      const soldier = unit(engine, HURT);
      const now = soldier.activeCommand?.label === "Retreating";
      if (now && !fleeing) flights++;
      fleeing = now;
      heldFire ||= !now && soldier.engagementPolicy === "IGNORE";
    }

    expect(flights).toBe(1);
    expect(heldFire).toBe(false);
    expect(apart(engine)).toBeLessThanOrEqual(2);
  });

  it("leaves through extraction when no squadmate is alive", () => {
    const engine = corridor([hurt(8)]);

    run(engine, 1500);

    expect(unit(engine, HURT).state).toBe(UnitState.Extracted);
  });

  it("obeys a player order", () => {
    const engine = corridor([hurt(9), fit(10, { aiEnabled: false })]);
    engine.applyCommand({
      type: CommandType.MOVE_TO,
      unitIds: [HURT],
      target: cellCenter({ x: 1, y: 0 }),
    });

    run(engine, 1500);

    expect(Math.floor(unit(engine, HURT).pos.x)).toBe(1);
  });

  it("follows the least hurt when everyone is badly wounded", () => {
    const engine = corridor([hurt(1), fit(2, { hp: 20 })]);

    let widest = 0;
    for (let i = 0; i < 1500; i++) {
      engine.update(16);
      widest = Math.max(widest, apart(engine));
    }

    expect(
      engine.getState().objectives.find((o) => o.id === "disk")?.state,
    ).toBe("Completed");
    // One cell more than 2 while the leader is walking away
    expect(widest).toBeLessThanOrEqual(3);
  });

  it("does not count as the lighter soldier the Heavy leaves artifacts to", () => {
    const engine = corridor([fit(2, { archetypeId: "heavy" }), hurt(1)]);
    const heavy = unit(engine, FIT);

    expect(
      mayFetch(
        heavy,
        { id: "a", kind: "Recover", state: "Pending", carryRequired: true },
        engine.getState(),
      ),
    ).toBe(true);
  });
});
