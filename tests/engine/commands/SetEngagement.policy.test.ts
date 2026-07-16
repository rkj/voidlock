import { describe, it, expect, beforeEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  MapDefinition,
  CellType,
  UnitState,
  CommandType,
  SquadConfig,
  EnemyType,
  AIProfile,
} from "@src/shared/types";

import { asEnemyId, asUnitId } from "@src/shared/types/ids";
import { asWorldPos } from "@src/shared/types/geometry";
describe("Command: SET_ENGAGEMENT (Policy Logic)", () => {
  let engine: CoreEngine;
  const map: MapDefinition = {
    width: 10,
    height: 10,
    cells: Array(100)
      .fill(null)
      .map((_, i) => ({
        x: i % 10,
        y: Math.floor(i / 10),
        type: CellType.Floor,
      })),
    spawnPoints: [],
    extraction: { x: 9, y: 9 },
    objectives: [],
  };

  beforeEach(() => {
    const defaultSquad: SquadConfig = {
      soldiers: [{ archetypeId: "assault" }],
      inventory: {},
    };
    engine = new CoreEngine({
      map: map,
      seed: 123,
      squadConfig: defaultSquad,
      agentControlEnabled: false,
      debugOverlayEnabled: false
    });
    engine.clearUnits();
    // @ts-ignore
    engine.addUnit({
      id: asUnitId("u1"),
      pos: { x: 0.5, y: 0.5 },
      hp: 100,
      maxHp: 100,
      state: UnitState.Idle,
      stats: {
        damage: 10,
        fireRate: 100,
        accuracy: 1000,
        soldierAim: 90,
        equipmentAccuracyBonus: 0,
        attackRange: 10,
        speed: 20,
      },
      aiProfile: AIProfile.STAND_GROUND,
      commandQueue: [],
      engagementPolicy: "IGNORE", // Start with IGNORE
      archetypeId: "assault",
      kills: 0,
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
    });
    // @ts-ignore
    engine.addEnemy({
      id: asEnemyId("e1"),
      pos: { x: 1.5, y: 0.5 }, // Adjacent
      hp: 100,
      maxHp: 100,
      type: EnemyType.Grunt,
      damage: 0,
      fireRate: 1000,
      accuracy: 1000,
      attackRange: 1,
      speed: 2,
      difficulty: 1,
    });
  });

  it("should NOT attack when Idle if policy is IGNORE", () => {
    // Unit is Idle. Enemy is in range. Policy is IGNORE.
    // Spec says: "IGNORE: Hold fire (Stealth/Run), except while OVERWATCH_POINT is active."

    engine.update(100);

    const state = engine.getState();
    const u1 = state.units.find((u) => u.id === "u1");
    const e1 = state.enemies.find((e) => e.id === "e1");

    expect(u1?.state).not.toBe(UnitState.Attacking);
    expect(e1?.hp).toBe(100);
  });

  it("should attack if policy is IGNORE but unit is overwatching", () => {
    const u1Obj = engine.getRawState().units.find((u) => u.id === "u1");
    if (u1Obj) {
      u1Obj.activeCommand = {
        type: CommandType.OVERWATCH_POINT,
        target: asWorldPos({ x: 5, y: 5 }),
        unitIds: [u1Obj.id],
      };
    }

    engine.update(100);

    const state = engine.getState();
    const u1 = state.units.find((u) => u.id === "u1");
    const e1 = state.enemies.find((e) => e.id === "e1");

    expect(u1?.state).toBe(UnitState.Attacking);
    expect(e1?.hp).toBeLessThan(100);
  });

  it("should attack if policy is changed to ENGAGE", () => {
    // Change policy to ENGAGE
    engine.applyCommand({
      type: CommandType.SET_ENGAGEMENT,
      unitIds: [asUnitId("u1")],
      mode: "ENGAGE",
    });

    engine.update(100);

    const state = engine.getState();
    const u1 = state.units.find((u) => u.id === "u1");
    const e1 = state.enemies.find((e) => e.id === "e1");

    expect(u1?.state).toBe(UnitState.Attacking);
    expect(e1?.hp).toBeLessThan(100);
  });

  it("should NOT reset Manual IGNORE to ENGAGE when idle", () => {
    // Remove enemy to ensure unit is safe and not isolated (no threats)
    engine.setEnemies([]);

    // Set Manual IGNORE
    engine.applyCommand({
      type: CommandType.SET_ENGAGEMENT,
      unitIds: [asUnitId("u1")],
      mode: "IGNORE",
    });

    // Update to process command
    engine.update(100);

    let u1 = engine.getState().units.find((u) => u.id === "u1");
    expect(u1?.engagementPolicy).toBe("IGNORE");

    // Now ensure unit is Idle and check if it resets
    // It is already Idle since we didn't move it.
    // The reset logic runs in update().

    engine.update(100); // Trigger potential reset

    u1 = engine.getState().units.find((u) => u.id === "u1");
    expect(u1?.engagementPolicy).toBe("IGNORE"); // Should still be IGNORE
  });
});
