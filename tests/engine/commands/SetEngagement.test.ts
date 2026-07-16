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
describe("Command: SET_ENGAGEMENT", () => {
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
    }; // Default unit for tests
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
        attackRange: 5,
        speed: 20,
      },
      aiProfile: AIProfile.STAND_GROUND,
      commandQueue: [],
      archetypeId: "assault",
      kills: 0,
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
    });
    // @ts-ignore
    engine.addEnemy({
      id: asEnemyId("e1"),
      pos: { x: 5.5, y: 0.5 },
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

  it("should stop and attack by default (ENGAGE)", () => {
    // Move past enemy
    engine.applyCommand({
      type: CommandType.MOVE_TO,
      unitIds: [asUnitId("u1")],
      target: asWorldPos({ x: 9, y: 0 }),
    });

    // Run updates until in range
    // Distance starts at 5. Range is 5. Should attack immediately if in range?
    // 0.5 to 5.5 is dist 5.0. Range 5 + 0.5 = 5.5.
    // So u1 starts in range of e1.
    engine.update(100);

    const state = engine.getState();
    const u1 = state.units.find((u) => u.id === "u1");
    const e1 = state.enemies.find((e) => e.id === "e1");

    expect(u1?.state).toBe(UnitState.Attacking);
    expect(e1?.hp).toBeLessThan(100);
    // Position should effectively be start position (or very close)
    expect(u1?.pos.x).toBeCloseTo(0.5, 1);
  });

  it("should ignore enemy and keep moving if policy is IGNORE", () => {
    // Set IGNORE
    engine.applyCommand({
      type: CommandType.SET_ENGAGEMENT,
      unitIds: [asUnitId("u1")],
      mode: "IGNORE",
    });

    // Move past enemy
    engine.applyCommand({
      type: CommandType.MOVE_TO,
      unitIds: [asUnitId("u1")],
      target: asWorldPos({ x: 9, y: 0 }),
    });

    engine.update(100);

    const state = engine.getState();
    const u1 = state.units.find((u) => u.id === "u1");
    const e1 = state.enemies.find((e) => e.id === "e1");

    expect(u1?.state).toBe(UnitState.Moving);
    expect(e1?.hp).toBe(100); // Should NOT have fired while moving
    // Should have moved (speed 20 tiles/s * 0.1s = 2.0 tiles?) 
    // wait, speed is 20. 20/30 * 100 / 1000 = 0.066?
    expect(u1?.pos.x).toBeGreaterThan(0.5);
  });
});
