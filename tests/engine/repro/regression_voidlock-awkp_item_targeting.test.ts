import { asEnemyId, asItemId, asUnitId } from "@src/shared/types/ids";
import { describe, it, expect } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  CommandType,
  MapDefinition,
  CellType,
  Command,
  Enemy,
  EnemyType,
} from "@src/shared/types";

describe("Item Targeting (voidlock-awkp)", () => {
  const mockMap: MapDefinition = {
    width: 5,
    height: 5,
    cells: [],
    squadSpawn: { x: 2, y: 2 },
  };
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 5; x++) {
      mockMap.cells.push({ x, y, type: CellType.Floor });
    }
  }

  it("Medkit should only heal the actor even if targetUnitId is specified", () => {
    const engine = new CoreEngine({
      map: mockMap,
      seed: 1,
      squadConfig: {
        soldiers: [
          { archetypeId: "assault", id: "unit-1", hp: 50, maxHp: 100 },
          { archetypeId: "medic", id: "unit-2", hp: 10, maxHp: 100 },
        ],
        inventory: { medkit: 1 },
      },
      agentControlEnabled: false,
      debugOverlayEnabled: false
    });

    // Unit 1 uses medkit on Unit 2
    const cmd: Command = {
      type: CommandType.USE_ITEM,
      unitIds: [asUnitId("unit-1")],
      itemId: asItemId("medkit"),
      targetUnitId: asUnitId("unit-2"),
    };

    engine.applyCommand(cmd);

    // Advance time to complete channeling
    // Assault speed 20. Base 3000ms * (30/20) = 4500ms.
    engine.update(5000);

    const finalState = engine.getState();
    const finalUnit1 = finalState.units.find((u) => u.id === "unit-1")!;
    const finalUnit2 = finalState.units.find((u) => u.id === "unit-2")!;

    // Unit 1 should be healed
    expect(finalUnit1.hp).toBe(100);
    // Unit 2 should NOT be healed
    expect(finalUnit2.hp).toBe(10);
    expect(finalState.squadInventory["medkit"]).toBe(0);
  });

  it("Grenade should support targetUnitId and damage that enemy", () => {
    const engine = new CoreEngine({
      map: mockMap,
      seed: 1,
      squadConfig: {
        soldiers: [{ archetypeId: "assault", id: "unit-1" }],
        inventory: { frag_grenade: 1 },
      },
      agentControlEnabled: false,
      debugOverlayEnabled: false
    });

    // Manually add an enemy
    engine.addEnemy({
      id: "enemy-1",
      pos: { x: 3.5, y: 3.5 },
      hp: 100,
      maxHp: 100,
      type: EnemyType.WarriorDrone,
      damage: 10,
      fireRate: 1000,
      accuracy: 50,
      attackRange: 1,
      speed: 20,
      difficulty: 1,
    } as unknown as Enemy);

    // Unit 1 uses grenade on enemy-1
    const cmd: Command = {
      type: CommandType.USE_ITEM,
      unitIds: [asUnitId("unit-1")],
      itemId: asItemId("frag_grenade"),
      targetUnitId: asEnemyId("enemy-1"),
    };

    engine.applyCommand(cmd);

    // Grenade is instant (channelTime: undefined)
    engine.update(100);

    const finalState = engine.getState();
    expect(finalState.stats.aliensKilled).toBe(1);
    expect(finalState.squadInventory["frag_grenade"]).toBe(0);
  });
});
