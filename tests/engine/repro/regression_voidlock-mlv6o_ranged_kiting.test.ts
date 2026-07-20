import { describe, it, expect } from "vitest";
import { UnitState, EnemyType, AIProfile } from "@src/shared/types";
import { asEnemyId, asUnitId } from "@src/shared/types/ids";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";

// voidlock-mlv6o: RUSH-profile soldiers charged to 1.5 tiles regardless of
// weapon range — walking riflemen (range 10) into xeno-mite bite range,
// where mite DPS wins the trade. Fixes under test:
//  1. RUSH closes only to effective firing range (80% of attackRange).
//  2. Ranged units step away from enemies that closed inside melee range
//     instead of brawling (kiting); STAND_GROUND still holds by design.
describe("Regression voidlock-mlv6o: ranged units fight at range", () => {
  function setupEngine() {
    const engine = makeEngine({
      map: makeFloorMap(20, 5, { spawnPoints: [], extraction: undefined }),
      squadConfig: { soldiers: [], inventory: {} },
    });
    engine.clearUnits();
    return engine;
  }

  it("a rushing rifleman stops at firing range instead of closing to melee", () => {
    const engine = setupEngine();
    engine.addUnit(
      createMockUnit({
        id: asUnitId("rifleman"),
        pos: { x: 1.5, y: 2.5 },
        aiProfile: AIProfile.RUSH,
        engagementPolicy: "ENGAGE",
        aiEnabled: true,
        stats: {
          damage: 0, // do not kill the target — we only observe movement
          fireRate: 600,
          accuracy: 95,
          soldierAim: 90,
          attackRange: 10,
          speed: 20,
          equipmentAccuracyBonus: 0,
        },
      }),
    );
    engine.addEnemy(
      createMockEnemy({
        id: asEnemyId("mite"),
        pos: { x: 18.5, y: 2.5 },
        type: EnemyType.XenoMite,
        state: UnitState.Idle,
        speed: 0, // stationary target
        damage: 0,
        hp: 999999,
        maxHp: 999999,
      }),
    );

    let minDist = Infinity;
    for (let i = 0; i < 300; i++) {
      engine.update(100);
      const u = engine.getState().units[0];
      const e = engine.getState().enemies[0];
      const d = Math.hypot(u.pos.x - e.pos.x, u.pos.y - e.pos.y);
      minDist = Math.min(minDist, d);
    }
    // Old behavior: closes to RUSH_DISTANCE_THRESHOLD (1.5). New: stops
    // around 80% of attackRange (8), with a cell of slack for the last step.
    expect(minDist).toBeGreaterThan(5);
  });

  it("a ranged unit steps away from an enemy inside melee range", () => {
    const engine = setupEngine();
    engine.addUnit(
      createMockUnit({
        id: asUnitId("rifleman"),
        pos: { x: 10.5, y: 2.5 },
        aiProfile: AIProfile.RUSH,
        engagementPolicy: "ENGAGE",
        aiEnabled: true,
        stats: {
          damage: 0,
          fireRate: 600,
          accuracy: 95,
          soldierAim: 90,
          attackRange: 10,
          speed: 20,
          equipmentAccuracyBonus: 0,
        },
      }),
    );
    engine.addEnemy(
      createMockEnemy({
        id: asEnemyId("mite"),
        pos: { x: 11.5, y: 2.5 }, // 1 tile away — inside melee threat
        type: EnemyType.XenoMite,
        state: UnitState.Idle,
        speed: 0,
        damage: 0,
        hp: 999999,
        maxHp: 999999,
      }),
    );

    const start = engine.getState().units[0].pos;
    let maxDist = 0;
    for (let i = 0; i < 100; i++) {
      engine.update(100);
      const u = engine.getState().units[0];
      const e = engine.getState().enemies[0];
      maxDist = Math.max(maxDist, Math.hypot(u.pos.x - e.pos.x, u.pos.y - e.pos.y));
    }
    // The unit must have opened distance from the adjacent enemy.
    const startDist = Math.hypot(start.x - 11.5, start.y - 2.5);
    expect(maxDist).toBeGreaterThan(startDist + 0.5);
  });

  it("a STAND_GROUND unit holds position even with an enemy adjacent", () => {
    const engine = setupEngine();
    engine.addUnit(
      createMockUnit({
        id: asUnitId("anchor"),
        pos: { x: 10.5, y: 2.5 },
        aiProfile: AIProfile.STAND_GROUND,
        engagementPolicy: "ENGAGE",
        aiEnabled: true,
        stats: {
          damage: 0,
          fireRate: 600,
          accuracy: 95,
          soldierAim: 90,
          attackRange: 10,
          speed: 20,
          equipmentAccuracyBonus: 0,
        },
      }),
    );
    engine.addEnemy(
      createMockEnemy({
        id: asEnemyId("mite"),
        pos: { x: 11.5, y: 2.5 },
        type: EnemyType.XenoMite,
        state: UnitState.Idle,
        speed: 0,
        damage: 0,
        hp: 999999,
        maxHp: 999999,
      }),
    );

    for (let i = 0; i < 60; i++) {
      engine.update(100);
    }
    const u = engine.getState().units[0];
    expect(Math.hypot(u.pos.x - 10.5, u.pos.y - 2.5)).toBeLessThan(0.5);
  });
});
