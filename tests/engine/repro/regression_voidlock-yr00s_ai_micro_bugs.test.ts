import { asEnemyId, asUnitId } from "@src/shared/types/ids";
import { describe, it, expect } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  MapDefinition,
  CellType,
  UnitState,
  EnemyType,
  MissionType,
  Unit,
  Enemy,
  AIProfile,
} from "@src/shared/types";
import { AI } from "@src/engine/config/GameConstants";

function createSoldier(id: string, x: number, y: number): Unit {
  return {
    id: asUnitId(id),
    pos: { x, y },
    hp: 100,
    maxHp: 100,
    innateMaxHp: 100,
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
  };
}

function createVip(id: string, x: number, y: number): Unit {
  return {
    ...createSoldier(id, x, y),
    archetypeId: "vip",
    aiProfile: AIProfile.RETREAT,
    aiEnabled: false,
    stats: {
      damage: 0,
      fireRate: 0,
      accuracy: 1000,
      soldierAim: 90,
      equipmentAccuracyBonus: 0,
      attackRange: 0,
      speed: 20,
    },
  };
}

function createRangedEnemy(id: string, x: number, y: number): Enemy {
  const enemy: Partial<Enemy> = {
    id: asEnemyId(id),
    pos: { x, y },
    hp: 50,
    maxHp: 50,
    type: EnemyType.SpitterAcid,
    damage: 10,
    fireRate: 800,
    accuracy: 1000,
    attackRange: 6,
    speed: 2,
    difficulty: 1,
  };
  return enemy as Enemy;
}

describe("regression voidlock-yr00s: AI micro-bugs", () => {
  describe("RangedKiteAI flee diagonals", () => {
    it("kites away through a {+2,-2} diagonal escape route", () => {
      // 7x7 map, walls everywhere except:
      // - enemy cell (2,4)
      // - threat soldier cell (2,5) directly south of the enemy
      // - an L-shaped corridor (3,4) -> (3,3) -> (3,2) -> (4,2)
      // The only flee candidate that is walkable and farther from the
      // threat is (4,2) = enemy pos + {+2,-2}, one of the two diagonals
      // that were missing from findFleeTarget's candidate list.
      const walkable = new Set(["2,4", "2,5", "3,4", "3,3", "3,2", "4,2"]);
      const cells = [];
      for (let y = 0; y < 7; y++) {
        for (let x = 0; x < 7; x++) {
          cells.push({
            x,
            y,
            type: walkable.has(`${x},${y}`) ? CellType.Floor : CellType.Void,
          });
        }
      }
      const map: MapDefinition = {
        width: 7,
        height: 7,
        cells,
        spawnPoints: [],
        extraction: undefined,
        objectives: [],
      };

      const engine = new CoreEngine({
        map,
        seed: 123,
        squadConfig: { soldiers: [], inventory: {} },
        agentControlEnabled: true,
        debugOverlayEnabled: false,
      });
      engine.clearUnits();

      engine.addEnemy(createRangedEnemy("e1", 2.5, 4.5));
      engine.addUnit(createSoldier("s1", 2.5, 5.5));

      engine.update(100);

      const enemy = engine.getState().enemies[0];
      expect(enemy).toBeDefined();
      // Before the fix the candidate list had no {+2,-2} offset, so the
      // cornered enemy found no flee target and never received a path.
      expect(enemy.path).toBeDefined();
      expect(enemy.path!.length).toBeGreaterThan(0);
      const dest = enemy.path![enemy.path!.length - 1];
      expect(dest).toEqual({ x: 4, y: 2 });
    });
  });

  describe("VipBehavior LOS rescue range", () => {
    function makeCorridorEngine(): CoreEngine {
      // 14x3 open corridor: clear line of sight along y=1.
      const cells = [];
      for (let y = 0; y < 3; y++) {
        for (let x = 0; x < 14; x++) {
          cells.push({ x, y, type: CellType.Floor });
        }
      }
      const map: MapDefinition = {
        width: 14,
        height: 3,
        cells,
        spawnPoints: [],
        extraction: undefined,
        objectives: [],
      };
      const engine = new CoreEngine({
        map,
        seed: 123,
        squadConfig: { soldiers: [], inventory: {} },
        agentControlEnabled: true,
        debugOverlayEnabled: false,
        missionType: MissionType.EscortVIP,
      });
      engine.clearUnits();
      return engine;
    }

    it("does NOT rescue the VIP from beyond VIP_RESCUE_LOS_RANGE even with LOS", () => {
      const engine = makeCorridorEngine();
      engine.addUnit(createVip("vip-1", 0.5, 1.5));
      // Clear LOS down the corridor, but distance 10 > VIP_RESCUE_LOS_RANGE (8).
      engine.addUnit(createSoldier("s1", 10.5, 1.5));

      engine.update(100);

      const vip = engine.getState().units.find((u) => u.id === "vip-1");
      expect(vip).toBeDefined();
      expect(vip!.aiEnabled).toBe(false);
    });

    it("rescues the VIP with LOS inside VIP_RESCUE_LOS_RANGE", () => {
      const engine = makeCorridorEngine();
      engine.addUnit(createVip("vip-1", 0.5, 1.5));
      // Distance 6 <= VIP_RESCUE_LOS_RANGE (8), clear LOS.
      expect(AI.VIP_RESCUE_LOS_RANGE).toBeGreaterThanOrEqual(6);
      engine.addUnit(createSoldier("s1", 6.5, 1.5));

      engine.update(100);

      const vip = engine.getState().units.find((u) => u.id === "vip-1");
      expect(vip).toBeDefined();
      expect(vip!.aiEnabled).toBe(true);
    });
  });
});
