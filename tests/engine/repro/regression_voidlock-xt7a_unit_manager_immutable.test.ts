import { asEnemyId, asUnitId } from "@src/shared/types/ids";
import { describe, it, expect, beforeEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { makeEngine } from "@tests/helpers/EngineFactory";
import {
  MapDefinition,
  CellType,
  UnitState,
  CommandType,
  SquadConfig,
  AIProfile,
  EnemyType,
} from "@src/shared/types";
import { asWorldPos } from "@src/shared/types/geometry";

describe("UnitManager Immutable Integration Regression", () => {
  let engine: CoreEngine;
  const mockMap: MapDefinition = {
    width: 10,
    height: 10,
    cells: [],
    spawnPoints: [],
    extraction: { x: 9, y: 9 },
    objectives: [],
  };

  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 10; x++) {
      mockMap.cells.push({ x, y, type: CellType.Floor });
    }
  }

  beforeEach(() => {
    const defaultSquad: SquadConfig = {
      soldiers: [{ archetypeId: "scout" }],
      inventory: {},
    };
    engine = makeEngine({
      map: mockMap,
      squadConfig: defaultSquad,
      agentControlEnabled: false,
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
        damage: 20,
        fireRate: 500,
        accuracy: 1000,
        soldierAim: 100, // Guaranteed hit
        attackRange: 5,
        speed: 200,
        equipmentAccuracyBonus: 0,
      },
      aiProfile: AIProfile.STAND_GROUND,
      commandQueue: [],
      archetypeId: "scout",
      kills: 0,
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
    });
  });

  it("unit should move to target when not attacking", () => {
    engine.applyCommand({
      type: CommandType.MOVE_TO,
      unitIds: [asUnitId("u1")],
      target: asWorldPos({ x: 5, y: 5 }),
    });

    const initialState = engine.getState();
    const initialPos = initialState.units[0].pos;

    // Update a few times
    for (let i = 0; i < 5; i++) {
      engine.update(100);
    }

    const state = engine.getState();
    const unit = state.units[0];

    // Check if it moved at all
    const moved = unit.pos.x !== initialPos.x || unit.pos.y !== initialPos.y;
    expect(moved).toBe(true);
    expect(unit.state).toBe(UnitState.Moving);
  });

  it("unit should shoot at enemy and stay in attacking state", () => {
    // Add an enemy in range
    // @ts-ignore
    engine.addEnemy({
      id: asEnemyId("e1"),
      type: EnemyType.XenoMite,
      pos: { x: 2.5, y: 0.5 },
      hp: 100,
      maxHp: 100,
      damage: 10,
      fireRate: 500,
      accuracy: 1000,
      attackRange: 2,
      speed: 1,
      difficulty: 1,
    });

    // Wait for combat to start
    engine.update(100);

    const state = engine.getState();
    const unit = state.units[0];
    const enemy = state.enemies[0];

    expect(unit.state).toBe(UnitState.Attacking);

    expect(enemy.hp).toBeLessThan(enemy.maxHp);
  });

  it("escort logic should correctly update unit positions without mutation issues", () => {
    // Add VIP

    // @ts-ignore
    engine.addUnit({
      id: asUnitId("vip"),

      pos: { x: 1.5, y: 1.5 },

      hp: 100,

      maxHp: 100,

      state: UnitState.Idle,

      stats: {
        damage: 0,

        fireRate: 0,

        accuracy: 0,

        soldierAim: 0,

        attackRange: 0,

        speed: 10,

        equipmentAccuracyBonus: 0,
      },

      aiProfile: AIProfile.STAND_GROUND,

      commandQueue: [],

      archetypeId: "vip",

      kills: 0,

      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],

    });

    // Order u1 to escort vip

    engine.applyCommand({
      type: CommandType.ESCORT_UNIT,

      unitIds: [asUnitId("u1")],

      targetId: asUnitId("vip"),
    });

    // Order vip to move

    engine.applyCommand({
      type: CommandType.MOVE_TO,

      unitIds: [asUnitId("vip")],

      target: asWorldPos({ x: 5, y: 5 }),
    });

    // Update for a few ticks

    for (let i = 0; i < 5; i++) {
      engine.update(100);
    }

    const state = engine.getState();

    const u1 = state.units.find((u) => u.id === "u1")!;

    const vip = state.units.find((u) => u.id === "vip")!;

    expect(vip.state).toBe(UnitState.Moving);

    expect(u1.activeCommand?.type).toBe(CommandType.ESCORT_UNIT);

    // u1 should also be moving to follow vip

    expect(u1.state).toBe(UnitState.Moving);
  });
});
