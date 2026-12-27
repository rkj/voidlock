import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockUnit } from "@tests/helpers/MockFactory";
import type { MapDefinition } from "@src/shared/types";
import { UnitState } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";

// A squad left to itself explores what it can reach and then leaves.

const wall = (x: number, y: number, length: number) =>
  Array.from({ length }, (_, i) => ({
    p1: { x, y: y + i },
    p2: { x, y: y + i + 1 },
  }));

function run(map: MapDefinition, squad: { x: number; y: number }[]) {
  const engine = makeEngine({ map });
  engine.clearUnits();
  engine.clearEnemies();
  squad.forEach((pos, i) =>
    engine.addUnit(createMockUnit({ id: asUnitId(`u${i}`), pos })),
  );
  for (let i = 0; i < 1200; i++) engine.update(100);
  return engine.getState();
}

describe("autonomous exploration", () => {
  it("does not wait for floor that no door leads to", () => {
    const map = makeFloorMap(10, 3, {
      walls: wall(8, 0, 3),
      spawnPoints: [],
      extraction: { x: 0, y: 0 },
    });
    const state = run(map, [{ x: 0.5, y: 1.5 }]);
    expect(state.units[0].state).toBe(UnitState.Extracted);
  });

  it("explores a room behind a locked door", () => {
    const map = makeFloorMap(12, 3, {
      walls: [...wall(8, 0, 1), ...wall(8, 2, 1)],
      doors: [
        {
          id: "door",
          segment: [
            { x: 7, y: 1 },
            { x: 8, y: 1 },
          ],
          orientation: "Vertical",
          state: "Locked",
          hp: 100,
          maxHp: 100,
          openDuration: 1,
        },
      ],
      spawnPoints: [],
      extraction: { x: 0, y: 0 },
    });
    const state = run(map, [{ x: 0.5, y: 1.5 }]);
    expect(state.units[0].state).toBe(UnitState.Extracted);
    expect(state.gridState[1 * 12 + 11] & 2).toBe(2);
  });

  it("lets two soldiers work separate branches to the end", () => {
    const map = makeFloorMap(21, 3, {
      walls: wall(1, 1, 0),
      spawnPoints: [],
      extraction: { x: 10, y: 0 },
    });
    const state = run(map, [
      { x: 9.5, y: 1.5 },
      { x: 11.5, y: 1.5 },
    ]);
    expect(state.units.map((u) => u.state)).toEqual([
      UnitState.Extracted,
      UnitState.Extracted,
    ]);
  });
});
