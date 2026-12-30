import { afterEach, describe, it, expect } from "vitest";
import { Director } from "@src/engine/Director";
import { PRNG } from "@src/shared/PRNG";
import { EnemyType, MissionType } from "@src/shared/types";
import type { Enemy } from "@src/shared/types";
import type { CampaignNodeType } from "@src/shared/campaign_types";
import {
  EnemyIntroductionRules,
} from "@src/content/libraries";
import { applyOverrides, resetOverrides } from "@src/harness/overrides";
import { DIRECTOR } from "@src/engine/config/GameConstants";

/** Runs the Director for `waves` turns and returns everything it spawned. */
function spawns(options: {
  roster?: EnemyType[];
  rank?: number;
  waves?: number;
  seed?: number;
  missionType?: MissionType;
  nodeType?: CampaignNodeType;
  squadHasSentry?: boolean;
}): { enemy: Enemy; turn: number }[] {
  const found: { enemy: Enemy; turn: number }[] = [];
  let turn = 0;
  const director = new Director({
    spawnPoints: [{ id: "s", pos: { x: 1, y: 1 }, radius: 1 }],
    prng: new PRNG(options.seed ?? 1),
    onSpawn: (enemy) => found.push({ enemy, turn }),
    itemEffectService: { handleUseItem: () => {} },
    roster: options.roster,
    rank: options.rank ?? 9,
    missionType: options.missionType,
    nodeType: options.nodeType,
    squadHasSentry: options.squadHasSentry ?? true,
    countAlive: (type) => found.filter((f) => f.enemy.type === type).length,
  });
  director.preSpawn();
  for (turn = 1; turn <= (options.waves ?? 12); turn++) {
    director.update(DIRECTOR.TURN_DURATION_MS);
  }
  return found;
}

const points = (waves: ReturnType<typeof spawns>, turn: number) =>
  waves
    .filter((s) => s.turn === turn)
    .reduce((sum, s) => sum + s.enemy.difficulty, 0);

const describeRoster = (type: EnemyType) => {
  const rule = EnemyIntroductionRules[type]!;
  const seeds = Array.from({ length: 30 }, (_, i) => i + 1);
  const of = (seed: number, options: Parameters<typeof spawns>[0]) =>
    spawns({ ...options, seed }).filter((s) => s.enemy.type === type);

  describe(`Director roster: ${type}`, () => {
    it("is not spawned unless it is on the list", () => {
      for (const seed of seeds) expect(of(seed, { roster: [] })).toEqual([]);
    });

    it("arrives from its rank and threat, one alive at a time", () => {
      let appeared = 0;
      for (const seed of seeds) {
        const found = of(seed, { roster: [type], rank: rule.minRank });
        expect(found.length).toBeLessThanOrEqual(rule.maxAlive);
        for (const s of found) {
          expect(s.turn * DIRECTOR.THREAT_PER_TURN).toBeGreaterThanOrEqual(
            rule.minThreat,
          );
          expect(s.enemy.difficulty).toBe(rule.cost);
        }
        appeared += found.length;
      }
      expect(appeared).toBeGreaterThan(0);
    });

    it("is not spawned below its rank", () => {
      for (const seed of seeds) {
        expect(of(seed, { roster: [type], rank: rule.minRank - 1 })).toEqual([]);
      }
    });

    it("is never in the prologue", () => {
      const found = spawns({
        roster: [type],
        missionType: MissionType.Prologue,
      });
      expect(found.map((s) => s.enemy.type)).toEqual([EnemyType.Tutorial]);
    });

    it("comes out of the wave budget, not on top of it", () => {
      for (const seed of seeds) {
        const found = spawns({ roster: [type], seed });
        for (let turn = 1; turn <= 12; turn++) {
          expect(points(found, turn)).toBeLessThanOrEqual(turn);
        }
      }
    });
  });
};

describeRoster(EnemyType.Lurker);

it("ships the accepted expansion enemies at their own rank floors", () => {
  const expansionTypes = Object.keys(EnemyIntroductionRules);
  const draw = (rank: number, squadHasSentry = false) =>
    Array.from({ length: 30 }, (_, i) =>
      spawns({ rank, seed: i + 1, nodeType: "Elite", squadHasSentry }),
    ).flat().filter(({ enemy }) => expansionTypes.includes(enemy.type));

  expect(draw(0)).toEqual([]);
  expect(draw(1)).toEqual([]);
  const shipped = draw(2);
  expect(shipped.length).toBeGreaterThan(0);
  for (const { enemy, turn } of shipped) {
    expect(enemy.type).toBe(EnemyType.Lurker);
    expect(enemy.difficulty).toBe(3);
    expect(turn * DIRECTOR.THREAT_PER_TURN).toBeGreaterThanOrEqual(30);
  }
  const later = draw(3);
  expect(new Set(later.map(({ enemy }) => enemy.type))).toEqual(
    new Set([EnemyType.Lurker, EnemyType.AcidMarksman]),
  );
  for (const { enemy, turn } of later) {
    expect(enemy.difficulty).toBe(3);
    expect(turn * DIRECTOR.THREAT_PER_TURN).toBeGreaterThanOrEqual(
      enemy.type === EnemyType.AcidMarksman ? 40 : 30,
    );
  }
  expect(draw(4, true).some(({ enemy }) => enemy.type === EnemyType.Breacher)).toBe(false);
  expect(draw(4, true).some(({ enemy }) => enemy.type === EnemyType.SignalLeech)).toBe(false);
  const late = draw(5, false);
  expect(new Set(late.map(({ enemy }) => enemy.type))).toEqual(
    new Set([EnemyType.Lurker, EnemyType.AcidMarksman, EnemyType.Breacher]),
  );
  for (const { enemy, turn } of late.filter(({ enemy }) => enemy.type === EnemyType.Breacher)) {
    expect(enemy.difficulty).toBe(4);
    expect(turn * DIRECTOR.THREAT_PER_TURN).toBeGreaterThanOrEqual(60);
  }
  const withSentry = draw(5, true);
  expect(new Set(withSentry.map(({ enemy }) => enemy.type))).toEqual(
    new Set([
      EnemyType.Lurker,
      EnemyType.AcidMarksman,
      EnemyType.Breacher,
      EnemyType.SignalLeech,
    ]),
  );
  for (const { enemy, turn } of withSentry.filter(({ enemy }) => enemy.type === EnemyType.SignalLeech)) {
    expect(enemy.difficulty).toBe(2);
    expect(turn * DIRECTOR.THREAT_PER_TURN).toBeGreaterThanOrEqual(60);
  }
  expect(EnemyIntroductionRules[EnemyType.SignalLeech]?.maxAlive).toBe(1);
});
describeRoster(EnemyType.AcidMarksman);
describeRoster(EnemyType.BroodTender);
describeRoster(EnemyType.Breacher);

describe("Director roster: the Breacher at Elite nodes", () => {
  afterEach(resetOverrides);
  const breachers = (nodeType: CampaignNodeType) =>
    Array.from({ length: 30 }, (_, i) =>
      spawns({
        roster: [EnemyType.Breacher],
        rank: 0,
        nodeType,
        seed: i + 1,
      }),
    )
      .flat()
      .filter((s) => s.enemy.type === EnemyType.Breacher);

  it("requires rank five by default, even at Elite nodes", () => {
    expect(breachers("Elite")).toEqual([]);
  });

  it("allows early Elite introductions through the legacy override", () => {
    applyOverrides(["introduction.breacher.elite=1"]);
    const found = breachers("Elite");
    expect(found.length).toBeGreaterThan(0);
    for (const s of found) {
      expect(s.turn * DIRECTOR.THREAT_PER_TURN).toBeGreaterThanOrEqual(
        EnemyIntroductionRules[EnemyType.Breacher]!.minThreat,
      );
    }
  });

  it("is not at an early ordinary fight", () => {
    expect(breachers("Combat")).toEqual([]);
  });
});
describeRoster(EnemyType.SignalLeech);

describe("Director roster: the Signal Leech and sentries", () => {
  const leeches = (squadHasSentry: boolean) =>
    Array.from({ length: 30 }, (_, i) =>
      spawns({
        roster: [EnemyType.SignalLeech],
        squadHasSentry,
        seed: i + 1,
      }),
    )
      .flat()
      .filter((s) => s.enemy.type === EnemyType.SignalLeech);

  it("comes only when the squad carries a sentry", () => {
    expect(leeches(true).length).toBeGreaterThan(0);
    expect(leeches(false)).toEqual([]);
  });
});
