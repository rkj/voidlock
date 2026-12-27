import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeCorridorMap, makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";
import type { CoreEngine } from "@src/engine/CoreEngine";
import { EnemyType } from "@src/shared/types";

// A ranged enemy with nowhere to retreat, or with an old path, still fights.

const bystander = (x: number, y: number) =>
  createMockUnit({
    pos: { x, y },
    hp: 1000,
    maxHp: 1000,
    engagementPolicy: "IGNORE",
    stats: { ...createMockUnit().stats, attackRange: 0 },
  });

const spitter = (x: number, y: number) =>
  createMockEnemy({
    type: EnemyType.SpitterAcid,
    pos: { x, y },
    attackRange: 6,
    accuracy: 100,
    speed: 20,
  });

function prepare(engine: CoreEngine) {
  engine.clearUnits();
  engine.clearEnemies();
  return engine;
}

const run = (engine: CoreEngine, ticks: number) => {
  for (let i = 0; i < ticks; i++) engine.update(16);
  return engine.getState().enemies[0];
};

describe("ranged enemy pursuit and retreat", () => {
  it("shoots from a dead end instead of walking on along an old path", () => {
    const engine = prepare(
      makeEngine({
        map: makeCorridorMap(8),
        agentControlEnabled: false,
      }),
    );
    engine.addUnit(bystander(2.5, 0.5));
    engine.addEnemy({
      ...spitter(0.5, 0.5),
      path: [
        { x: 1, y: 0 },
        { x: 2, y: 0 },
      ],
      targetPos: { x: 1.5, y: 0.5 },
    });
    const enemy = run(engine, 60);
    expect(enemy.lastAttackTime).toBeDefined();
    expect(enemy.pos.x).toBeLessThan(1);
  });

  it("moves on once its target is gone and a door on its route has closed", () => {
    const engine = prepare(
      makeEngine({
        // The mission needs a soldier: one is sealed off in the lower row
        map: makeFloorMap(8, 2, {
          walls: Array.from({ length: 8 }, (_, x) => ({
            p1: { x, y: 1 },
            p2: { x: x + 1, y: 1 },
          })),
          doors: [
            {
              id: "door",
              segment: [
                { x: 3, y: 0 },
                { x: 4, y: 0 },
              ],
              orientation: "Vertical",
              state: "Closed",
              hp: 100,
              maxHp: 100,
              openDuration: 1,
            },
          ],
          spawnPoints: [],
          extraction: { x: 7, y: 0 },
        }),
        agentControlEnabled: false,
      }),
    );
    engine.addUnit(bystander(7.5, 1.5));
    engine.addEnemy({
      ...spitter(1.5, 0.5),
      path: [2, 3, 4, 5].map((x) => ({ x, y: 0 })),
      targetPos: { x: 2.5, y: 0.5 },
    });
    let furthest = 0;
    for (let i = 0; i < 12; i++)
      furthest = Math.max(furthest, run(engine, 60).pos.x);
    expect(furthest).toBeGreaterThan(4);
  });
});
