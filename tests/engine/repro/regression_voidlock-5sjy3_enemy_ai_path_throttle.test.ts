import { asEnemyId, asUnitId } from "@src/shared/types/ids";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { SwarmMeleeAI } from "@src/engine/ai/EnemyAI";
import { RangedKiteAI } from "@src/engine/ai/RangedKiteAI";
import { Pathfinder } from "@src/engine/Pathfinder";
import { GameGrid } from "@src/engine/GameGrid";
import { LineOfSight } from "@src/engine/LineOfSight";
import { PRNG } from "@src/shared/PRNG";
import {
  Enemy,
  Unit,
  GameState,
  CellType,
  UnitState,
  MapDefinition,
} from "@src/shared/types";

describe("Regression voidlock-5sjy3: Enemy AI pathfinding and target-finding throttle", () => {
  let pathfinder: Pathfinder;
  let los: LineOfSight;
  let gameGrid: GameGrid;
  let prng: PRNG;
  let mockMap: MapDefinition;

  beforeEach(() => {
    mockMap = {
      width: 10,
      height: 10,
      cells: Array(100).fill(null).map((_, i) => ({
        x: i % 10,
        y: Math.floor(i / 10),
        type: CellType.Floor,
      })),
      spawnPoints: [],
      extraction: { x: 9, y: 9 },
    };
    gameGrid = new GameGrid(mockMap);
    pathfinder = new Pathfinder(gameGrid.getGraph(), new Map());
    los = {
      hasLineOfSight: () => true,
    } as any;
    prng = new PRNG(123);
  });

  it("should reconstruct paths correctly using push + reverse", () => {
    const path = pathfinder.findPath({ x: 0, y: 0 }, { x: 2, y: 2 });
    expect(path).toBeDefined();
    expect(path?.length).toBeGreaterThan(0);
    const lastCell = path![path!.length - 1];
    expect(lastCell.x).toBe(2);
    expect(lastCell.y).toBe(2);
  });

  it("SwarmMeleeAI should skip repathing on non-staggered ticks if target has not moved", () => {
    const meleeAI = new SwarmMeleeAI();
    const findPathSpy = vi.spyOn(pathfinder, "findPath");

    // @ts-ignore
    const enemy: Enemy = {
      id: asEnemyId("enemy_1"), // Numeric value 1
      pos: { x: 0.5, y: 0.5 },
      hp: 100,
      maxHp: 100,
      type: "grunt" as any,
      damage: 10,
      fireRate: 1000,
      accuracy: 50,
      attackRange: 1.5,
      speed: 10,
      difficulty: 1,
      path: [],
    };

    // @ts-ignore
    const target: Unit = {
      id: asUnitId("u1"),
      pos: { x: 2.5, y: 2.5 },
      hp: 100,
      maxHp: 100,
      state: UnitState.Idle,
      stats: {
        damage: 10,
        fireRate: 1000,
        accuracy: 1000,
        soldierAim: 100,
        attackRange: 10,
        speed: 10,
        equipmentAccuracyBonus: 0,
      },
      commandQueue: [],
      kills: 0,
      damageDealt: 0,
      objectivesCompleted: 0,
      positionHistory: [],
    };

    const state: GameState = {
      t: 0,
      units: [target],
      enemies: [enemy],
      mines: [],
      turrets: [],
      loot: [],
      objectives: [],
      map: mockMap,
      discoveredCells: [],
      visibleCells: [],
      status: "Playing",
      // @ts-ignore
      settings: {
        timeScale: 1.0,
        targetTimeScale: 1.0,
        debugSnapshots: false,
      },
      commandLog: [],
    };

    // First call: path is empty, should run think and find path
    meleeAI.think({ enemy, state, grid: gameGrid, pathfinder, los, prng });
    expect(findPathSpy).toHaveBeenCalledTimes(1);
    expect(enemy.path?.length).toBeGreaterThan(0);

    const initialPathLength = enemy.path?.length || 0;
    findPathSpy.mockClear();

    // Call on next tick (t = 16ms): target has not moved, path exists, should NOT repath
    state.t = 16;
    meleeAI.think({ enemy, state, grid: gameGrid, pathfinder, los, prng });
    expect(findPathSpy).not.toHaveBeenCalled();
    expect(enemy.path?.length).toBe(initialPathLength);

    // Clear path to simulate target lock expiry or need to repath
    enemy.path = [];
    findPathSpy.mockClear();
    meleeAI.think({ enemy, state, grid: gameGrid, pathfinder, los, prng });
    expect(findPathSpy).toHaveBeenCalledTimes(1);
  });
});
