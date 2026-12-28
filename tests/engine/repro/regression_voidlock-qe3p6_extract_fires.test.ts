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
import type { EngagementPolicy, Unit } from "@src/shared/types";

// A soldier under an extract order ran past aliens without ever shooting. The
// order now leaves the engagement policy to decide, as a move order does
// (docs/spec/commands.md).

/**
 * A soldier 12 cells from extraction, with an alien down a side branch that
 * only comes into sight half way there.
 */
function setup(soldier: Partial<Unit>, disk: boolean) {
  const row = Array.from({ length: 14 }, (_, x) => ({ x, y: 0 }));
  const side = [1, 2, 3, 4].map((y) => ({ x: 4, y }));
  const engine = makeEngine({
    map: makeFloorMap(14, 5, {
      cells: [...row, ...side].map((c) => ({ ...c, type: "Floor" as const })),
      spawnPoints: [],
      extraction: { x: 0, y: 0 },
      objectives: disk
        ? [{ id: "disk", kind: "Recover", targetCell: { x: 12, y: 0 } }]
        : [],
    }),
    missionType: MissionType.Default,
  });
  engine.clearUnits();
  engine.clearEnemies();
  engine.addUnit(
    createMockUnit({
      pos: { x: 12.5, y: 0.5 },
      aiProfile: AIProfile.STAND_GROUND,
      ...soldier,
    }),
  );
  engine.addEnemy(
    createMockEnemy({
      type: EnemyType.Hive,
      pos: { x: 4.5, y: 3.5 },
      hp: 100,
      maxHp: 100,
      damage: 0,
      attackRange: 0,
      speed: 0,
    }),
  );
  return engine;
}

/** Runs the walk out and reports what happened on the way. */
function walkOut(engine: ReturnType<typeof setup>) {
  const soldier = () => engine.getState().units[0];
  const alien = () => engine.getState().enemies.find((e) => e.hp > 0);
  let stoodFiring = 0;
  for (let i = 0; i < 2000 && soldier().state !== UnitState.Extracted; i++) {
    const before = { x: soldier().pos.x, hp: alien()?.hp };
    engine.update(16);
    const hit = before.hp !== undefined && (alien()?.hp ?? 0) < before.hp;
    if (hit && soldier().pos.x === before.x) stoodFiring++;
  }
  return { soldier: soldier(), alienHp: alien()?.hp ?? 0, stoodFiring };
}

describe.each([
  ["a player's extract order", false],
  ["an extraction the AI decides on", true],
])("voidlock-qe3p6: %s", (_, byAi) => {
  function run(policy: EngagementPolicy) {
    const engine = setup({ engagementPolicy: policy }, byAi);
    if (!byAi) {
      engine.applyCommand({
        type: CommandType.EXTRACT,
        unitIds: [engine.getState().units[0].id],
      });
    }
    return walkOut(engine);
  }

  it("under ENGAGE stops to shoot the alien and then leaves", () => {
    const { soldier, alienHp, stoodFiring } = run("ENGAGE");

    expect(alienHp).toBe(0);
    expect(stoodFiring).toBeGreaterThan(1);
    expect(soldier.state).toBe(UnitState.Extracted);
    expect(soldier.engagementPolicy).toBe("ENGAGE");
  });

  it("under IGNORE runs past it", () => {
    const { soldier, alienHp } = run("IGNORE");

    expect(alienHp).toBe(100);
    expect(soldier.state).toBe(UnitState.Extracted);
    expect(soldier.engagementPolicy).toBe("IGNORE");
  });
});

describe("voidlock-qe3p6: a wounded soldier walking out alone", () => {
  it("shoots on the way", () => {
    const engine = setup({ hp: 10 }, false);

    const { soldier, alienHp } = walkOut(engine);

    expect(alienHp).toBe(0);
    expect(soldier.state).toBe(UnitState.Extracted);
  });
});
