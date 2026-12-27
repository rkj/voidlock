import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";
import { EnemyType } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";

// An enemy whose first soldier in range is behind a wall shoots the next one.

const HIDDEN = { id: "hidden", pos: { x: 0.5, y: 4.5 } };
const EXPOSED = { id: "exposed", pos: { x: 4.5, y: 0.5 } };

function run(order: (typeof HIDDEN)[]) {
  const engine = makeEngine({
    map: makeFloorMap(6, 6, {
      walls: [{ p1: { x: 0, y: 2 }, p2: { x: 1, y: 2 } }],
      spawnPoints: [],
      extraction: { x: 5, y: 5 },
    }),
    agentControlEnabled: false,
  });
  engine.clearUnits();
  engine.clearEnemies();
  for (const { id, pos } of order) {
    engine.addUnit(
      createMockUnit({
        id: asUnitId(id),
        pos,
        hp: 1000,
        maxHp: 1000,
        engagementPolicy: "IGNORE",
        stats: { ...createMockUnit().stats, attackRange: 0 },
      }),
    );
  }
  engine.addEnemy(
    createMockEnemy({
      type: EnemyType.SpitterAcid,
      pos: { x: 0.5, y: 0.5 },
      attackRange: 6,
      accuracy: 100,
      speed: 0,
    }),
  );
  // The first shot, before the soldiers' own AI can move them
  engine.update(16);
  return engine.getState().enemies[0];
}

describe("enemy target selection skips a soldier it cannot hit", () => {
  it.each([
    ["hidden first", [HIDDEN, EXPOSED]],
    ["exposed first", [EXPOSED, HIDDEN]],
  ])("%s", (_name, order) => {
    const enemy = run(order);
    expect(enemy.lastAttackTarget).toEqual(EXPOSED.pos);
  });
});
