import { describe, it, expect } from "vitest";
import { LineOfSight } from "@src/engine/LineOfSight";
import { GameGrid } from "@src/engine/GameGrid";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";
import type { Door, MapDefinition } from "@src/shared/types";
import { EnemyType } from "@src/shared/types";

// A door aperture is the middle third of a cell edge. The firing footprint is
// 0.6 cells wide, so it narrows to 0.2 cells where it passes through a door.

/** Columns 0-1 and 2-3 are two rooms joined by the door in row 1. */
function twoRooms(
  state: Door["state"] = "Open",
  extraWalls: NonNullable<MapDefinition["walls"]> = [],
): MapDefinition {
  return makeFloorMap(4, 3, {
    walls: [
      { p1: { x: 2, y: 0 }, p2: { x: 2, y: 1 } },
      { p1: { x: 2, y: 2 }, p2: { x: 2, y: 3 } },
      ...extraWalls,
    ],
    doors: [
      {
        id: "door",
        segment: [
          { x: 1, y: 1 },
          { x: 2, y: 1 },
        ],
        orientation: "Vertical",
        state,
        hp: 100,
        maxHp: 100,
        // Slow enough not to close while nobody stands next to it
        openDuration: 1000,
      },
    ],
    spawnPoints: [],
    extraction: { x: 0, y: 2 },
  });
}

function lineOfSight(map: MapDefinition) {
  const doors = new Map((map.doors ?? []).map((d) => [d.id, d]));
  return new LineOfSight(new GameGrid(map).getGraph(), doors);
}

const fires = (map: MapDefinition, a: [number, number], b: [number, number]) => {
  const los = lineOfSight(map);
  const p = { x: a[0], y: a[1] };
  const q = { x: b[0], y: b[1] };
  return [los.hasLineOfFire(p, q), los.hasLineOfFire(q, p)];
};

describe("line of fire through a door", () => {
  it("passes an open door straight on", () => {
    expect(fires(twoRooms(), [0.5, 1.5], [3.5, 1.5])).toEqual([true, true]);
  });

  it("passes an open door at an angle", () => {
    expect(fires(twoRooms(), [0.5, 0.5], [3.5, 2.5])).toEqual([true, true]);
  });

  it("is stopped by a strut when the shot itself misses the aperture", () => {
    expect(fires(twoRooms(), [0.5, 1.1], [3.5, 1.1])).toEqual([false, false]);
  });

  it("is stopped by a strut when the narrow footprint clips it", () => {
    // Centre crosses at 0.40, inside the aperture; one side crosses at 0.30
    expect(fires(twoRooms(), [0.5, 1.4], [3.5, 1.4])).toEqual([false, false]);
  });

  it("is stopped by a closed door", () => {
    expect(fires(twoRooms("Closed"), [0.5, 1.5], [3.5, 1.5])).toEqual([
      false,
      false,
    ]);
  });

  it("keeps the full width away from the door", () => {
    // Past the door, a wall that only an outer ray of the footprint meets
    const stub = [{ p1: { x: 3, y: 1 }, p2: { x: 3, y: 2 } }];
    expect(fires(twoRooms("Open", stub), [0.5, 0.5], [3.5, 2.5])).toEqual([
      false,
      false,
    ]);
  });

  it("lets two units facing each other at an angle both fire", () => {
    const engine = makeEngine({
      map: twoRooms(),
      agentControlEnabled: false,
    });
    engine.clearUnits();
    engine.clearEnemies();
    engine.addUnit(createMockUnit({ pos: { x: 0.5, y: 0.5 } }));
    engine.addEnemy(
      createMockEnemy({
        type: EnemyType.SpitterAcid,
        pos: { x: 3.5, y: 2.5 },
        attackRange: 10,
        accuracy: 100,
        speed: 0,
        // Alive at the end of the run, so its last shot can be read
        hp: 1000,
        maxHp: 1000,
      }),
    );
    for (let i = 0; i < 100; i++) engine.update(16);
    const state = engine.getState();
    expect(state.units[0].lastAttackTime).toBeDefined();
    expect(state.enemies[0].lastAttackTime).toBeDefined();
  });
});
