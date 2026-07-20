import { describe, it, expect, beforeEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { isCellVisible } from "@src/shared/VisibilityUtils";
import {
  MapDefinition,
  UnitState,
  CommandType,
  SquadConfig,
  AIProfile,
  EnemyType,
} from "@src/shared/types";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { makeEngine } from "@tests/helpers/EngineFactory";

import { asEnemyId, asUnitId } from "@src/shared/types/ids";
describe("Autonomous RUSH Behavior", () => {
  let engine: CoreEngine;
  const mockMap: MapDefinition = makeFloorMap(10, 10, {
    spawnPoints: [],
    objectives: [],
  });

  beforeEach(() => {
    const defaultSquad: SquadConfig = {
      soldiers: [{ archetypeId: "scout" }],
      inventory: {},
    };
    engine = makeEngine({
      map: mockMap,
      squadConfig: defaultSquad,
      debugOverlayEnabled: true
    }); // agentControlEnabled = true
    engine.clearUnits();
  });

  it("RUSHing unit should move towards enemy autonomously", () => {
    // @ts-ignore
    engine.addUnit({
      id: asUnitId("u1"),
      pos: { x: 0.5, y: 0.5 },
      hp: 100,
      maxHp: 100,
      state: UnitState.Idle,
      stats: {
        damage: 20,
        fireRate: 500,
        accuracy: 1000,
        soldierAim: 100,
        attackRange: 2, // Short range
        speed: 200,
        equipmentAccuracyBonus: 0,
      },
      aiProfile: AIProfile.RUSH,
      aiEnabled: true,
      commandQueue: [],
      archetypeId: "scout",
      kills: 0,
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
    });

    // Add enemy out of range but visible. The unit's ACTIVE weapon governs
    // range (scout pistol: 6), so place the enemy beyond it — since
    // voidlock-mlv6o a rushing unit inside firing range holds and shoots
    // instead of closing further.
    // @ts-ignore
    engine.addEnemy({
      id: asEnemyId("e1"),
      type: EnemyType.XenoMite,
      pos: { x: 9.5, y: 0.5 },
      hp: 100,
      maxHp: 100,
      damage: 10,
      fireRate: 500,
      accuracy: 1000,
      attackRange: 2,
      speed: 0,
      difficulty: 1,
    });

    // Update. UnitAI should see enemy and issue MOVE_TO command via CombatBehavior
    engine.update(100);

    const state = engine.getState();
    const unit = state.units[0];

    // Debug visibility
    const enemyVisible = isCellVisible(state, 9, 0);
    expect(enemyVisible, "Enemy should be visible").toBe(true);

    // If CombatBehavior worked, the unit advanced toward the enemy. Since
    // voidlock-mlv6o it rushes to a FIRING position (~80% of weapon range
    // from the threat) rather than onto the enemy's cell.
    expect(unit.pos.x).toBeGreaterThan(0.5);

    // Keep running: the rusher reaches firing range and opens up, without
    // ever closing to melee.
    let attacked = false;
    for (let i = 0; i < 30 && !attacked; i++) {
      engine.update(100);
      attacked = engine.getState().units[0].state === UnitState.Attacking;
    }
    expect(attacked).toBe(true);
    const finalUnit = engine.getState().units[0];
    expect(9.5 - finalUnit.pos.x).toBeGreaterThan(2);
  });
});
