import { describe, it, expect, beforeEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { makeEngine } from "@tests/helpers/EngineFactory";
import {
  MapDefinition,
  UnitState,
} from "@src/shared/types";
import { makeFloorMap } from "@tests/helpers/MapFactory";

import { asUnitId } from "@src/shared/types/ids";
import { asWorldPos } from "@src/shared/types/geometry";
describe("Unit Position History", () => {
  const mockMap: MapDefinition = makeFloorMap();

  let engine: CoreEngine;

  const getUnit = () => engine.getState().units[0];

  beforeEach(() => {
    engine = makeEngine({
      map: mockMap,
      debugOverlayEnabled: true,
      skipDeployment: true,
    });
    engine.clearUnits();
  });

  it("should record cell positions in positionHistory when moving", () => {
    // @ts-ignore
    engine.addUnit({
      id: asUnitId("u1"),
      pos: { x: 0.5, y: 0.5 },
      hp: 100,
      maxHp: 100,
      state: UnitState.Idle,
      stats: {
        damage: 10,
        fireRate: 1000,
        accuracy: 100,
        soldierAim: 90,
        equipmentAccuracyBonus: 0,
        attackRange: 5,
        speed: 30, // Default assault speed is 20, but we can try to force 30
      },
      aiProfile: "NONE" as any,
      commandQueue: [],
      engagementPolicy: "ENGAGE",
      archetypeId: "assault",
      kills: 0,
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
    });

    // Move across several cells
    engine.applyCommand({
      type: "MOVE_TO" as any,
      unitIds: [asUnitId("u1")],
      target: asWorldPos({ x: 8, y: 0 })
    });

    // Update until it reaches (1,0)
    for (let i = 0; i < 50; i++) {
        engine.update(100);
        if (Math.floor(getUnit().pos.x) === 1) break;
    }
    expect(getUnit().positionHistory).toContainEqual({ x: 1, y: 0 });

    // Update until it reaches (8,0) or ring buffer fills up
    for (let i = 0; i < 500; i++) {
        engine.update(100);
        if (Math.floor(getUnit().pos.x) === 8) break;
    }

    const unit = getUnit();
    const coords = unit.positionHistory.map(c => `${c.x},${c.y}`);
    
    // Check ring buffer limit (max 6)
    expect(unit.positionHistory.length).toBe(6);
    
    // Last cell should be in history
    expect(coords).toContain("8,0");
    
    // Earliest cells should have been pushed out
    expect(coords).not.toContain("1,0");
    expect(coords).not.toContain("2,0");
  });
});
