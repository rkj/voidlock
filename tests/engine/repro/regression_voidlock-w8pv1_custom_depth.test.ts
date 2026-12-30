import { describe, expect, it } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { EnemyIntroductionRules } from "@src/content/libraries";
import {
  CellType,
  CommandType,
  EnemyType,
  MissionType,
} from "@src/shared/types";
import type { MapDefinition } from "@src/shared/types";

const EXPANSION_TYPES = new Set<string>(Object.keys(EnemyIntroductionRules));

const openMap: MapDefinition = {
  width: 6,
  height: 6,
  cells: Array.from({ length: 36 }, (_, i) => ({
    x: i % 6,
    y: Math.floor(i / 6),
    type: CellType.Floor,
    roomId: "room-1",
  })),
  doors: [],
  spawnPoints: [{ id: "sp-1", pos: { x: 5, y: 5 }, radius: 1 }],
  squadSpawn: { x: 0, y: 0 },
  extraction: { x: 0, y: 0 },
};

function runCustomWaves(options: {
  seed: number;
  enemyRosterRank?: number;
  hasSentry?: boolean;
  waves?: number;
  startingThreatLevel?: number;
  baseEnemyCount?: number;
  enemyGrowthPerMission?: number;
}) {
  const engine = new CoreEngine({
    map: openMap,
    seed: options.seed,
    squadConfig: {
      soldiers: [{ archetypeId: "assault", hp: 10000, maxHp: 10000 }],
      inventory: options.hasSentry ? { autocannon: 1 } : {},
    },
    agentControlEnabled: false,
    missionType: MissionType.Default,
    startingThreatLevel: options.startingThreatLevel ?? 60,
    baseEnemyCount: options.baseEnemyCount ?? 5,
    enemyGrowthPerMission: options.enemyGrowthPerMission ?? 0.5,
    missionDepth: 0,
    enemyRosterRank: options.enemyRosterRank,
  });
  const state = engine.getRawState();
  state.units[0].aiEnabled = false;
  const openingEnemies = state.enemies.length;
  const openingPoints = state.enemies.reduce((sum, e) => sum + e.difficulty, 0);
  const seen = new Set<string>();
  const record = () => {
    for (const enemy of engine.getRawState().enemies) {
      if (EXPANSION_TYPES.has(enemy.type)) seen.add(enemy.type);
    }
  };
  record();
  engine.applyCommand({ type: CommandType.START_MISSION });
  const waves = options.waves ?? 3;
  for (let i = 0; i < waves; i++) {
    engine.update(10_000);
    record();
  }
  return { openingEnemies, openingPoints, seen };
}

describe("voidlock-w8pv1: custom mission Campaign depth (enemyRosterRank)", () => {
  it("never draws expansion enemies at Sector 1 (rank 0)", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const result = runCustomWaves({ seed, enemyRosterRank: 0, hasSentry: true });
      expect([...result.seen]).toEqual([]);
    }
  }, 30_000);

  it("at Sector 6 (rank 5) draws Lurker, Acid Marksman, Breacher, and Signal Leech only with a sentry", () => {
    const withoutSentry = new Set<string>();
    const withSentry = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const base = runCustomWaves({ seed, enemyRosterRank: 0, hasSentry: false, waves: 0 });
      const a = runCustomWaves({ seed, enemyRosterRank: 5, hasSentry: false, waves: 2 });
      expect(a.openingPoints).toBe(base.openingPoints);
      for (const type of a.seen) withoutSentry.add(type);

      const b = runCustomWaves({ seed, enemyRosterRank: 5, hasSentry: true, waves: 2 });
      expect(b.openingPoints).toBe(base.openingPoints);
      for (const type of b.seen) withSentry.add(type);
    }
    expect(withoutSentry.has(EnemyType.Lurker)).toBe(true);
    expect(withoutSentry.has(EnemyType.AcidMarksman)).toBe(true);
    expect(withoutSentry.has(EnemyType.Breacher)).toBe(true);
    expect(withoutSentry.has(EnemyType.SignalLeech)).toBe(false);
    expect(withoutSentry.has(EnemyType.BroodTender)).toBe(false);

    expect(withSentry.has(EnemyType.Lurker)).toBe(true);
    expect(withSentry.has(EnemyType.AcidMarksman)).toBe(true);
    expect(withSentry.has(EnemyType.Breacher)).toBe(true);
    expect(withSentry.has(EnemyType.SignalLeech)).toBe(true);
    expect(withSentry.has(EnemyType.BroodTender)).toBe(false);
  }, 30_000);

  it("keeps opening points at zero and preserves custom wave sliders when enemyRosterRank is raised", () => {
    const make = (enemyRosterRank: number) =>
      new CoreEngine({
        map: openMap,
        seed: 7,
        squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
        agentControlEnabled: false,
        missionType: MissionType.Default,
        startingThreatLevel: 0,
        baseEnemyCount: 6,
        enemyGrowthPerMission: 0,
        missionDepth: 0,
        enemyRosterRank,
      });

    const sector1 = make(0);
    const sector6 = make(5);
    expect(sector1.getRawState().enemies.length).toBe(0);
    expect(sector6.getRawState().enemies.length).toBe(0);

    sector1.applyCommand({ type: CommandType.START_MISSION });
    sector6.applyCommand({ type: CommandType.START_MISSION });
    sector1.update(10_000);
    sector6.update(10_000);

    // At threat 10 only Mites are allowed at both sectors, so budgets must match exactly.
    // Under campaign waves, turn 1 would have budget 1; under custom baseEnemyCount=6 it exceeds 1.
    expect(sector1.getRawState().enemies.length).toBe(sector6.getRawState().enemies.length);
    expect(sector1.getRawState().enemies.length).toBeGreaterThan(1);
  });
});
