import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockUnit } from "@tests/helpers/MockFactory";
import type { CoreEngine } from "@src/engine/CoreEngine";
import { createEnemy } from "@src/engine/createEnemy";
import type { Enemy, EnemyType, MapDefinition, Unit } from "@src/shared/types";
import { asEnemyId, asUnitId } from "@src/shared/types/ids";

/**
 * A bare map with soldiers who stand where they are put and hold fire, and no
 * Director spawns, for watching one alien behave.
 */
export function arena(map: MapDefinition, seed = 7): CoreEngine {
  const engine = makeEngine({ map, seed, agentControlEnabled: false });
  engine.clearUnits();
  engine.clearEnemies();
  return engine;
}

// Soldiers leave the mission from the extraction cell, so it is kept in a far
// corner that no test puts them in.
export const floor = (width: number, height: number) =>
  makeFloorMap(width, height, { spawnPoints: [] });

/** A one-cell corridor with a shut door between `x - 1` and `x`. */
export const corridorWithDoor = (length: number, x: number) =>
  makeFloorMap(length, 1, {
    spawnPoints: [],
    extraction: { x: length - 1, y: 0 },
    doors: [
      {
        id: "door",
        segment: [
          { x: x - 1, y: 0 },
          { x, y: 0 },
        ],
        orientation: "Vertical",
        state: "Closed",
        hp: 100,
        maxHp: 100,
        openDuration: 1,
      },
    ],
  });

const centre = (x: number, y: number) => ({ x: x + 0.5, y: y + 0.5 });

export function addSoldier(
  engine: CoreEngine,
  id: string,
  x: number,
  y: number,
  overrides: Partial<Unit> = {},
) {
  engine.addUnit(
    createMockUnit({
      id: asUnitId(id),
      pos: centre(x, y),
      hp: 10_000,
      maxHp: 10_000,
      engagementPolicy: "IGNORE",
      ...overrides,
    }),
  );
}

export function addAlien(
  engine: CoreEngine,
  type: EnemyType,
  id: string,
  x: number,
  y: number,
  overrides: Partial<Enemy> = {},
) {
  engine.addEnemy({
    ...createEnemy({
      id: asEnemyId(id),
      type,
      pos: centre(x, y),
      jitter: { x: 0, y: 0 },
      difficulty: 1,
    }),
    ...overrides,
  });
}

export function moveSoldier(
  engine: CoreEngine,
  id: string,
  x: number,
  y: number,
) {
  engine.updateUnit(id, { pos: centre(x, y) });
}

export function run(engine: CoreEngine, seconds: number) {
  for (let i = 0; i < Math.round(seconds * 10); i++) engine.update(100);
}

export const alien = (engine: CoreEngine, id: string): Enemy => {
  const found = engine.getState().enemies.find((e) => e.id === id);
  if (!found) throw new Error(`No alien ${id}`);
  return found;
};

export const soldier = (engine: CoreEngine, id: string): Unit => {
  const found = engine.getState().units.find((u) => u.id === id);
  if (!found) throw new Error(`No soldier ${id}`);
  return found;
};

export const cellOf = (e: { pos: { x: number; y: number } }) => ({
  x: Math.floor(e.pos.x),
  y: Math.floor(e.pos.y),
});
