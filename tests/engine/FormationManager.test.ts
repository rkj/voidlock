import { describe, it, expect } from "vitest";
import { FormationManager } from "@src/engine/managers/FormationManager";
import { GameGrid } from "@src/engine/GameGrid";
import { MapDefinition, Unit, UnitState } from "@src/shared/types";
import { makeFloorMap } from "@tests/helpers/MapFactory";

describe("FormationManager", () => {
  const mockMap: MapDefinition = makeFloorMap(10, 10, {
    spawnPoints: undefined,
    extraction: undefined,
  });
  const grid = new GameGrid(mockMap);
  const formationManager = new FormationManager();

  it("should assign roles to escorts", () => {
    const targetUnit: Unit = {
      id: "target",
      pos: { x: 5.5, y: 5.5 },
      hp: 100,
      maxHp: 100,
      state: UnitState.Idle,
      stats: { speed: 1 } as any,
    } as any;

    const escorts: Unit[] = [
      { id: "escort1", pos: { x: 4.5, y: 4.5 }, stats: { speed: 1 } } as any,
      { id: "escort2", pos: { x: 6.5, y: 6.5 }, stats: { speed: 1 } } as any,
    ];

    const roles = formationManager.assignEscortRoles(escorts, targetUnit, grid);

    expect(roles.size).toBe(2);
    expect(roles.has("escort1")).toBe(true);
    expect(roles.has("escort2")).toBe(true);
  });
});
