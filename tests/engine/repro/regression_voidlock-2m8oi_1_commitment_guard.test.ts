import { describe, it, expect, beforeEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  MapDefinition,
  CellType,
  UnitState,
  EnemyType,
  AIProfile,
} from "@src/shared/types";

import { asUnitId } from "@src/shared/types/ids";
describe("AI Commitment Guard", () => {
  const mockMap: MapDefinition = {
    width: 10,
    height: 10,
    cells: Array(100)
      .fill(null)
      .map((_, i) => ({
        x: i % 10,
        y: Math.floor(i / 10),
        type: CellType.Floor,
      })),
    spawnPoints: [{ id: "s1", pos: { x: 1, y: 1 }, radius: 1 }],
    extraction: { x: 9, y: 9 },
  };

  let engine: CoreEngine;

  beforeEach(() => {
    engine = new CoreEngine({
      map: mockMap,
      seed: 123,
      squadConfig: { soldiers: [], inventory: {} },
      agentControlEnabled: true,
      debugOverlayEnabled: false
    });
    engine.clearUnits();
  });

  it("should skip lower priority behaviors if a committed plan is active", () => {
    // 1. Add a unit that would normally want to EXPLORE (Priority 4)
    // @ts-ignore
    engine.addUnit({
      id: asUnitId("u1"),
      pos: { x: 1.5, y: 1.5 },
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
        speed: 20,
      },
      aiProfile: AIProfile.STAND_GROUND,
      commandQueue: [],
      engagementPolicy: "ENGAGE",
      archetypeId: "test",
      kills: 0,
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
      aiEnabled: true,
    });

    // 2. Manually inject an activePlan with priority 2 (Combat-level)
    // and set it to expire in the future.
    const u1 = engine.getRawState().units[0];
    const target = { x: 5, y: 5 };
    const path = (engine as any).pathfinder.findPath({ x: 1, y: 1 }, target, true);
    
    u1.activePlan = {
      behavior: "TestPlan",
      goal: { x: target.x + 0.5, y: target.y + 0.5 },
      committedUntil: engine.getRawState().t + 5000,
      priority: 2, // Combat priority
    };
    // Set state to Moving to simulate a plan in progress
    u1.state = UnitState.Moving;
    u1.path = path;
    if (path && path.length > 0) {
        u1.targetPos = { x: path[0].x + 0.5, y: path[0].y + 0.5 };
    }

    // 3. Update. Normally, Exploration (Priority 4) would trigger if it was idle.
    // Here it should stay on its current plan because priority 4 < 2.
    engine.update(100);

    // 4. Verify it's STILL on its plan and hasn't picked up an Exploration target
    const updatedState = engine.getState();
    const updatedU1 = updatedState.units[0];
    
    expect(updatedU1.state).toBe(UnitState.Moving);
    expect(updatedU1.explorationTarget).toBeUndefined();
    expect(updatedU1.activePlan?.behavior).toBe("TestPlan");
  });

  it("should ALLOW higher priority behaviors even if a committed plan is active", () => {
    // 1. Add a unit that is AT extraction point and at LOW HP
    // @ts-ignore
    engine.addUnit({
      id: asUnitId("u1"),
      pos: { x: 9.5, y: 9.5 }, // Extraction point is (9, 9)
      hp: 10,
      maxHp: 100,
      state: UnitState.Idle,
      stats: {
        damage: 10,
        fireRate: 1000,
        accuracy: 100,
        soldierAim: 90,
        equipmentAccuracyBonus: 0,
        attackRange: 5,
        speed: 20,
      },
      aiProfile: AIProfile.STAND_GROUND,
      commandQueue: [],
      engagementPolicy: "ENGAGE",
      archetypeId: "test",
      kills: 0,
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
      aiEnabled: true,
    });

    // 2. Manually inject an activePlan with priority 3 (Objective-level)
    const u1 = engine.getRawState().units[0];
    u1.activePlan = {
      behavior: "TestPlan",
      goal: { x: 9.5, y: 9.5 },
      committedUntil: engine.getRawState().t + 5000,
      priority: 3, // Objective priority
    };

    // 3. Update. Interaction (Priority 1) should interrupt Objective (Priority 3).
    engine.update(100);

    // 4. Verify it HAS interrupted (state should be Channeling)
    const updatedState = engine.getState();
    const updatedU1 = updatedState.units[0];
    
    expect(updatedU1.state).toBe(UnitState.Channeling);
    expect(updatedU1.channeling?.action).toBe("Extract");
  });
});
