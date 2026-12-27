import { asEnemyId, asUnitId } from "@src/shared/types/ids";
import { describe, it, expect, beforeEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { makeEngine } from "@tests/helpers/EngineFactory";
import {
  MapDefinition,
  CellType,
  UnitState,
  EnemyType,
  BoundaryType,
  Unit,
  AIProfile,
} from "@src/shared/types";

function createUnit(id: string, x: number, y: number): Unit {
    return {
      id: asUnitId(id),
      pos: { x, y },
      hp: 100,
      maxHp: 100,
      state: UnitState.Idle,
      stats: {
        damage: 10,
        fireRate: 500,
        accuracy: 1000,
        soldierAim: 90,
        equipmentAccuracyBonus: 0,
        attackRange: 5,
        speed: 20,
      },
      archetypeId: "assault",
      kills: 0,
      damageDealt: 0,
      objectivesCompleted: 0,
      positionHistory: [],
      aiProfile: AIProfile.STAND_GROUND,
      commandQueue: [],
      aiEnabled: true,
      // @ts-ignore
      equipment: {
        rightHand: "rifle",
        leftHand: undefined,
        body: "basic_armor",
        feet: "boots"
      }
    };
}

describe("Enemy Door Interaction Regression", () => {
  let engine: CoreEngine;
  let map: MapDefinition;

  beforeEach(() => {
    // Two rooms connected by a door
    // Room 1: (0,0) to (2,2)
    // Room 2: (4,0) to (6,2)
    // Door at (3,1) between (3,1) and (4,1)
    const cells: any[] = [];
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 7; x++) {
        if (x !== 3 || y === 1) { // x=3 is Floor only at y=1 (the corridor)
          cells.push({ x, y, type: CellType.Floor });
        }
      }
    }
    
    map = {
      width: 7,
      height: 3,
      cells,
      boundaries: [
        { x1: 3, y1: 1, x2: 4, y2: 1, type: BoundaryType.Door, doorId: "door-1" }
      ],
      doors: [
        {
          id: "door-1",
          segment: [{ x: 3, y: 1 }, { x: 4, y: 1 }],
          orientation: "Vertical",
          state: "Closed",
          hp: 100,
          maxHp: 100,
          openDuration: 1,
        }
      ],
      spawnPoints: [],
      extraction: undefined,
      objectives: [],
    };

    engine = makeEngine({ map: map });
    engine.clearUnits();
  });

  it("should allow enemy to path through closed door to reach visible soldier", () => {
    // Enemy in Room 2
    // @ts-ignore
    engine.addEnemy({
      id: asEnemyId("e1"),
      pos: { x: 5.5, y: 1.5 },
      // The soldier can shoot through the open door (voidlock-fuddj); the
      // enemy has to live long enough to show where it walked
      hp: 1000,
      maxHp: 1000,
      type: EnemyType.SwarmMelee,
      damage: 10,
      fireRate: 500,
      accuracy: 1000,
      attackRange: 1,
      speed: 20,
      difficulty: 1,
    });

    // Soldier in Room 1
    engine.addUnit(createUnit("s1", 0.5, 1.5));

    // Initially, enemy should NOT have LOS because door is closed.
    // BUT the AI should still be able to path through it if it's "Hunting" or "Roam".

    // Run engine.
    for (let i = 0; i < 50; i++) {
        engine.update(100);
    }

    const finalEnemy = engine.getState().enemies[0];
    // If it can't path through doors, it will stay in Room 2.
    // If it can, it might be in Room 1 or near the door.
    expect(finalEnemy.pos.x).toBeLessThan(4);
  });
});
