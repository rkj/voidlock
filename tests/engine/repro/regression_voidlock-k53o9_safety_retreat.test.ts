import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";
import type { MapDefinition, Unit, Vector2 } from "@src/shared/types";
import { CommandType, EnemyType } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";
import { MathUtils } from "@src/shared/utils/MathUtils";

// The low-health retreat goes to a floor cell it can reach and that is farther
// from the threat, and leaves a soldier under orders alone.

const all = (map: MapDefinition) =>
  map.cells.map((c) => `${c.x},${c.y}`);

function setup(map: MapDefinition, pos: Vector2, enemy: Vector2, unit: Partial<Unit> = {}) {
  const engine = makeEngine({ map });
  engine.clearUnits();
  engine.clearEnemies();
  engine.revealCells(all(map));
  engine.addUnit(createMockUnit({ pos, hp: 10, maxHp: 100, ...unit }));
  engine.addEnemy(
    createMockEnemy({
      type: EnemyType.Hive,
      pos: enemy,
      hp: 1000,
      maxHp: 1000,
      damage: 0,
      attackRange: 0,
      speed: 0,
    }),
  );
  return engine;
}

const away = (engine: ReturnType<typeof setup>, enemy: Vector2) => {
  for (let i = 0; i < 90; i++) engine.update(16);
  return MathUtils.getDistance(engine.getState().units[0].pos, enemy);
};

const open = () =>
  makeFloorMap(9, 3, { spawnPoints: [], extraction: { x: 8, y: 2 } });

describe("low-health retreat", () => {
  it("moves off its own cell, away from the threat", () => {
    const enemy = { x: 1.5, y: 1.5 };
    const engine = setup(open(), { x: 3.5, y: 1.5 }, enemy);
    expect(away(engine, enemy)).toBeGreaterThan(2.5);
  });

  it("does not pick a refuge behind a wall", () => {
    // The nearest cells other than its own lie across the wall above
    const map = makeFloorMap(9, 2, {
      walls: Array.from({ length: 9 }, (_, x) => ({
        p1: { x, y: 1 },
        p2: { x: x + 1, y: 1 },
      })),
      spawnPoints: [],
      extraction: { x: 8, y: 1 },
    });
    const enemy = { x: 1.5, y: 1.5 };
    const engine = setup(map, { x: 3.5, y: 1.5 }, enemy);
    expect(away(engine, enemy)).toBeGreaterThan(2.5);
  });

  it("leaves a soldier under manual hold where they are", () => {
    const engine = setup(open(), { x: 3.5, y: 1.5 }, { x: 1.5, y: 1.5 }, {
      aiEnabled: false,
    });
    for (let i = 0; i < 90; i++) engine.update(16);
    expect(engine.getState().units[0].pos).toEqual({ x: 3.5, y: 1.5 });
  });

  it("does not divert a soldier ordered to extract", () => {
    const enemy = { x: 6.5, y: 0.5 };
    // IGNORE: under ENGAGE they would stop to shoot (voidlock-qe3p6)
    const engine = setup(open(), { x: 3.5, y: 2.5 }, enemy, {
      engagementPolicy: "IGNORE",
    });
    engine.applyCommand({
      type: CommandType.EXTRACT,
      unitIds: [asUnitId("mock-unit")],
    });
    for (let i = 0; i < 90; i++) engine.update(16);
    // Extraction is to the right: 1.4 s at 2/3 cells per second
    expect(engine.getState().units[0].pos.x).toBeGreaterThan(4);
  });
});
