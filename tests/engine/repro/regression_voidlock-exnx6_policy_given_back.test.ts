import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";
import {
  AIProfile,
  CommandType,
  EnemyType,
  MissionType,
} from "@src/shared/types";
import type { EngagementPolicy } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";
import { asUnitId } from "@src/shared/types/ids";

// The AI holds a soldier's fire while they flee or close up on a squadmate. It
// used to hand back ENGAGE afterwards, whatever the player had chosen.

const HURT = asUnitId("s1");

/**
 * A soldier with an alien in sight and a squadmate far off: at `hp` 10 they
 * flee, at full health they close up on the squadmate.
 */
function setup(hp: number) {
  const row = Array.from({ length: 14 }, (_, x) => ({ x, y: 0 }));
  const side = [1, 2, 3, 4].map((y) => ({ x: 4, y }));
  const engine = makeEngine({
    map: makeFloorMap(14, 5, {
      cells: [...row, ...side].map((c) => ({ ...c, type: "Floor" as const })),
      spawnPoints: [],
      extraction: { x: 13, y: 0 },
      objectives: [],
    }),
    missionType: MissionType.Default,
  });
  engine.clearUnits();
  engine.clearEnemies();
  const aiProfile = AIProfile.STAND_GROUND;
  engine.addUnit(
    createMockUnit({ id: HURT, pos: { x: 4.5, y: 0.5 }, hp, aiProfile }),
  );
  engine.addUnit(
    createMockUnit({
      id: asUnitId("s2"),
      pos: { x: 12.5, y: 0.5 },
      aiEnabled: false,
      aiProfile,
    }),
  );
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
  const soldier = () => engine.getState().units.find((u) => u.id === HURT)!;
  return { engine, soldier };
}

function choose(engine: ReturnType<typeof setup>["engine"], mode: EngagementPolicy) {
  engine.applyCommand({
    type: CommandType.SET_ENGAGEMENT,
    unitIds: [HURT],
    mode,
  });
}

/** Runs until the AI takes the soldier's fire away, then until it is back. */
function throughAHold({ engine, soldier }: ReturnType<typeof setup>) {
  const held = () => soldier().engagementPolicySource === "Autonomous";
  for (let i = 0; i < 200 && !held(); i++) engine.update(16);
  expect(held()).toBe(true);
  expect(soldier().engagementPolicy).toBe("IGNORE");
  for (let i = 0; i < 2000 && held(); i++) engine.update(16);
  expect(held()).toBe(false);
}

describe.each([
  ["fled", 10],
  ["closed up on a squadmate", 100],
])("voidlock-exnx6: after a soldier %s", (_, hp) => {
  it.each(["ENGAGE", "IGNORE"] as const)("they are on %s again", (mode) => {
    const run = setup(hp);
    choose(run.engine, mode);

    throughAHold(run);

    expect(run.soldier().engagementPolicy).toBe(mode);
  });
});

describe("voidlock-exnx6: the player's choice", () => {
  it("comes back after a flight when it was AVOID", () => {
    const run = setup(10);
    choose(run.engine, "AVOID");

    throughAHold(run);

    expect(run.soldier().engagementPolicy).toBe("AVOID");
  });

  it.each(["IGNORE", "AVOID"] as const)(
    "comes back when an order ends the flight: %s",
    (mode) => {
      const { engine, soldier } = setup(10);
      choose(engine, mode);
      for (let i = 0; i < 200; i++) {
        if (soldier().engagementPolicySource === "Autonomous") break;
        engine.update(16);
      }
      expect(soldier().engagementPolicySource).toBe("Autonomous");

      engine.applyCommand({
        type: CommandType.MOVE_TO,
        unitIds: [HURT],
        target: cellCenter({ x: 1, y: 0 }),
      });

      expect(soldier().engagementPolicy).toBe(mode);
    },
  );
});
