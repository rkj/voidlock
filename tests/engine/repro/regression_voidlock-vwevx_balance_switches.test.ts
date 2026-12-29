import { describe, it, expect, afterEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { Director, type DirectorDeps } from "@src/engine/Director";
import { DIRECTOR } from "@src/engine/config/GameConstants";
import { ItemEffectService } from "@src/engine/managers/ItemEffectService";
import { objectivesSecured } from "@src/engine/ai/behaviors/BehaviorUtils";
import { PRNG } from "@src/shared/PRNG";
import {
  CellType,
  MissionType,
  UnitState,
  type Enemy,
  type GameState,
  type MapDefinition,
  type SquadConfig,
} from "@src/shared/types";

/** DIRECTOR as the sweep's --override changes it. */
const tune = DIRECTOR as unknown as Record<keyof typeof DIRECTOR, number>;
const defaults = { ...tune };
afterEach(() => Object.assign(tune, defaults));

/** A director, and the points its next `waves` waves offer. */
function waves(deps: Partial<DirectorDeps> = {}): (waves: number) => number[] {
  const spawned: Enemy[] = [];
  const director = new Director({
    spawnPoints: [{ id: "sp1", pos: { x: 5, y: 5 }, radius: 1 }],
    prng: new PRNG(1),
    onSpawn: (enemy) => spawned.push(enemy),
    itemEffectService: new ItemEffectService(),
    startingPoints: 0,
    ...deps,
  });
  return (count) =>
    Array.from({ length: count }, () => {
      spawned.length = 0;
      director.update(DIRECTOR.TURN_DURATION_MS);
      return spawned.reduce((sum, e) => sum + e.difficulty, 0);
    });
}

const wavePoints = (count: number, deps: Partial<DirectorDeps> = {}) =>
  waves(deps)(count);

describe("wave budget (voidlock-vwevx)", () => {
  it("offers the campaign half budget and preserves the custom curve", () => {
    // Below threat 30 only one-point Mites spawn, so points are all spent
    expect(wavePoints(2)).toEqual([1, 1]);
    expect(wavePoints(2, { customWaves: { baseSize: 3, growth: 1 } })).toEqual([1, 2]);
    tune.DIFFICULTY_MEDIUM = tune.DIFFICULTY_HARD = 1;
    expect(wavePoints(5)).toEqual([1, 1, 2, 2, 3]);
  });

  it("offers ceil(n / divisor) points up to the cap", () => {
    tune.WAVE_BUDGET_DIVISOR = 2;
    tune.WAVE_POINT_CAP = 3;
    tune.DIFFICULTY_MEDIUM = tune.DIFFICULTY_HARD = 1;
    expect(wavePoints(9)).toEqual([1, 1, 2, 2, 3, 3, 3, 3, 3]);
  });
});

describe("return relief (voidlock-vwevx)", () => {
  it("caps secured campaign waves by default", () => {
    expect(wavePoints(4, { objectivesSecured: () => true })).toEqual([1, 1, 1, 1]);
  });

  it("caps waves while the objectives are secured, and banks nothing", () => {
    tune.SECURED_WAVE_POINT_CAP = 1;
    let secured = false;
    const next = waves({ objectivesSecured: () => secured });
    expect(next(2)).toEqual([1, 1]);
    secured = true;
    expect(next(2)).toEqual([1, 1]);
    // Dropped again: the fifth wave offers its own three points and no more
    secured = false;
    tune.DIFFICULTY_MEDIUM = tune.DIFFICULTY_HARD = 1;
    expect(next(1)).toEqual([3]);
  });

  it("follows the objective as it is picked up, dropped and failed", () => {
    const state = {
      objectives: [
        { id: "disk", kind: "Recover", state: "Pending" },
        { id: "hive", kind: "Kill", state: "Completed" },
      ],
      units: [{ state: UnitState.Idle, carriedObjectiveId: "disk" }],
    } as unknown as GameState;
    expect(objectivesSecured(state)).toBe(true);
    state.units[0].carriedObjectiveId = undefined;
    expect(objectivesSecured(state)).toBe(false);
    state.units[0].carriedObjectiveId = "disk";
    state.objectives[1].state = "Failed";
    expect(objectivesSecured(state)).toBe(false);
    state.objectives = [];
    expect(objectivesSecured(state)).toBe(false);
  });

  it("counts an escort once its VIP is rescued and alive", () => {
    const vip = {
      archetypeId: "vip",
      state: UnitState.Idle,
      awaitingRescue: true,
    };
    const state = {
      objectives: [{ id: "obj-escort", kind: "Escort", state: "Pending" }],
      units: [vip],
    } as unknown as GameState;
    expect(objectivesSecured(state)).toBe(false);
    state.units[0].awaitingRescue = false;
    expect(objectivesSecured(state)).toBe(true);
    state.units[0].state = UnitState.Dead;
    expect(objectivesSecured(state)).toBe(false);
  });
});

describe("boss hive ends waves (voidlock-vwevx)", () => {
  it("can be turned off for an experiment", () => {
    tune.BOSS_HIVE_ENDS_WAVES = 0;
    expect(wavePoints(2, { bossHiveDestroyed: () => true })).toEqual([1, 1]);
  });

  it("stops new waves once the hive is destroyed, when switched on", () => {
    tune.BOSS_HIVE_ENDS_WAVES = 1;
    expect(wavePoints(2, { bossHiveDestroyed: () => false })).toEqual([1, 1]);
    expect(wavePoints(2, { bossHiveDestroyed: () => true })).toEqual([0, 0]);
  });
});

/** A room `width` cells wide, spawn room far from the squad. */
function openingPoints(
  width: number,
  options: {
    missionDepth: number;
    campaignNodeId?: string;
    startingPoints?: number;
  },
): number {
  const map: MapDefinition = {
    width,
    height: width,
    cells: Array.from({ length: width * width }, (_, i) => ({
      x: i % width,
      y: Math.floor(i / width),
      type: CellType.Floor,
      roomId: "room-1",
    })),
    spawnPoints: [
      { id: "sp1", pos: { x: width - 1, y: width - 1 }, radius: 1 },
    ],
    squadSpawn: { x: 0, y: 0 },
    extraction: { x: 0, y: 0 },
  };
  const squadConfig: SquadConfig = {
    soldiers: [{ archetypeId: "assault" }],
    inventory: {},
  };
  const engine = new CoreEngine({
    map,
    seed: 1,
    squadConfig,
    missionType: MissionType.DestroyHive,
    nodeType: "Combat",
    baseEnemyCount: 2,
    enemyGrowthPerMission: 0.5,
    ...options,
  });
  return engine
    .getRawState()
    .enemies.filter((e) => e.id.startsWith("enemy-pre-"))
    .reduce((sum, e) => sum + e.difficulty, 0);
}

describe("starting pressure by map width (voidlock-vwevx)", () => {
  const campaign = { campaignNodeId: "node-1" };

  it("restores rank-based pressure when the width rule is disabled", () => {
    tune.STARTING_POINTS_BY_MAP_WIDTH = 0;
    expect(openingPoints(8, { ...campaign, missionDepth: 0 })).toBe(0);
    expect(openingPoints(8, { ...campaign, missionDepth: 4 })).toBe(4);
  });

  it("follows the map width on campaign missions when switched on", () => {
    tune.STARTING_POINTS_BY_MAP_WIDTH = 1;
    // floor(2 + 0.5 * clamp(width - 6, 0, 6))
    expect(openingPoints(6, { ...campaign, missionDepth: 0 })).toBe(2);
    expect(openingPoints(9, { ...campaign, missionDepth: 0 })).toBe(3);
    expect(openingPoints(10, { ...campaign, missionDepth: 8 })).toBe(4);
    expect(openingPoints(16, { ...campaign, missionDepth: 8 })).toBe(5);
  });

  it("leaves stated budgets and custom missions alone", () => {
    tune.STARTING_POINTS_BY_MAP_WIDTH = 1;
    expect(
      openingPoints(10, { ...campaign, missionDepth: 0, startingPoints: 7 }),
    ).toBe(7);
    expect(openingPoints(10, { missionDepth: 0 })).toBe(0);
  });
});
