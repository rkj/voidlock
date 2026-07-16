import type { Unit, Enemy, GameState } from "@src/shared/types";
import {
  AIProfile,
  EngineMode,
  EnemyType,
  MissionType,
  UnitState,
  asEnemyId,
  asUnitId,
} from "@src/shared/types";

export function createMockUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: asUnitId("mock-unit"),
    pos: { x: 0, y: 0 },
    hp: 100,
    maxHp: 100,
    innateMaxHp: 100,
    state: UnitState.Idle,
    stats: {
      damage: 20,
      fireRate: 600,
      accuracy: 95,
      soldierAim: 90,
      attackRange: 10,
      speed: 20,
      equipmentAccuracyBonus: 0,
    },
    aiProfile: AIProfile.STAND_GROUND,
    commandQueue: [],
    positionHistory: [],
    archetypeId: "assault",
    kills: 0,
    damageDealt: 0,
    objectivesCompleted: 0,
    ...overrides,
  };
}

export function createMockEnemy(overrides: Partial<Enemy> = {}): Enemy {
  return {
    id: asEnemyId("mock-enemy"),
    pos: { x: 0, y: 0 },
    hp: 50,
    maxHp: 50,
    state: UnitState.Idle,
    type: EnemyType.SwarmMelee,
    damage: 15,
    fireRate: 800,
    accuracy: 50,
    attackRange: 1,
    speed: 30,
    difficulty: 1,
    ...overrides,
  };
}

export function createMockGameState(
  overrides: Partial<GameState> = {},
): GameState {
  return {
    t: 0,
    seed: 0,
    missionType: MissionType.Default,
    map: {
      width: 10,
      height: 10,
      cells: [],
    },
    units: [],
    enemies: [],
    gridState: new Uint8Array(100),
    objectives: [],
    stats: {
      threatLevel: 0,
      aliensKilled: 0,
      elitesKilled: 0,
      scrapGained: 0,
      casualties: 0,
    },
    status: "Playing",
    settings: {
      mode: EngineMode.Simulation,
      debugOverlayEnabled: false,
      debugSnapshots: false,
      losOverlayEnabled: false,
      timeScale: 1.0,
      targetTimeScale: 1.0,
      isPaused: false,
      isSlowMotion: false,
      allowTacticalPause: true,
    },
    squadInventory: {},
    loot: [],
    mines: [],
    turrets: [],
    ...overrides,
  };
}
