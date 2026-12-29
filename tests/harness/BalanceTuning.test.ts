import { describe, it, expect, afterEach } from "vitest";
import { DIRECTOR_EXPANSION_ROSTER, ItemLibrary } from "@src/content/libraries";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import { DIRECTOR } from "@src/engine/config/GameConstants";
import { Director } from "@src/engine/Director";
import type { ItemEffectHandler } from "@src/engine/interfaces/IDirector";
import { PRNG } from "@src/shared/PRNG";
import { beyondNoise, compareSweeps, pairUp } from "@src/harness/CompareReport";
import type { SweepResult } from "@src/harness/MissionSweep";
import {
  applyOverrides,
  resetOverrides,
  rulesWith,
} from "@src/harness/overrides";
import { parseLoadout } from "@src/harness/scenario";

describe("balance tuning options (voidlock-s803n)", () => {
  afterEach(resetOverrides);

  it("changes constants, prices and presets, and puts them back", () => {
    const wave = DIRECTOR.WAVE_CAP;
    const price = ItemLibrary["mine"].cost;
    const roster = [...DIRECTOR_EXPANSION_ROSTER];
    const overrides = applyOverrides([
      "constants.DIRECTOR.WAVE_CAP=2",
      "item.mine.cost=1",
      "campaign.RECRUIT_COST=60",
      "roster.acid-marksman=1",
      "rules.Standard.baseEnemyCount=1",
      "rules.baseEnemyCount=9",
      "mission.startingPoints=7",
    ]);
    expect(DIRECTOR.WAVE_CAP).toBe(2);
    expect(ItemLibrary["mine"].cost).toBe(1);
    expect(CAMPAIGN_DEFAULTS.RECRUIT_COST).toBe(60);
    expect(DIRECTOR_EXPANSION_ROSTER).toEqual([...roster, "acid-marksman"]);
    expect(rulesWith("Standard", overrides).baseEnemyCount).toBe(1);
    expect(rulesWith("Clone", overrides).baseEnemyCount).toBe(9);
    expect(overrides.mission.startingPoints).toBe(7);
    resetOverrides();
    expect(DIRECTOR.WAVE_CAP).toBe(wave);
    expect(ItemLibrary["mine"].cost).toBe(price);
    expect(DIRECTOR_EXPANSION_ROSTER).toEqual(roster);
  });

  // Tuning plan round two, step 2: the cap is checked apart from the divisor
  it("offers 40 points through 120 s with the wave cap, 42 without", () => {
    const offered = (custom?: { baseSize: number; growth: number }) => {
      const director = new Director({
        spawnPoints: [],
        prng: new PRNG(1),
        onSpawn: () => {},
        itemEffectService: {} as ItemEffectHandler,
        customWaves: custom,
      });
      const waves = 120_000 / DIRECTOR.TURN_DURATION_MS;
      let sum = 0;
      for (let turn = 1; turn <= waves; turn++) {
        sum += director["waveBudget"](turn * DIRECTOR.THREAT_PER_TURN);
      }
      return sum;
    };
    applyOverrides(["constants.DIRECTOR.WAVE_POINT_CAP=-1"]);
    expect(offered()).toBe(42);
    applyOverrides(["constants.DIRECTOR.WAVE_POINT_CAP=5"]);
    expect(offered()).toBe(40);
    // Custom wave budgets come from the sliders. The spawn count has a separate cap.
    expect(offered({ baseSize: 6, growth: 2 })).toBe(180);
  });

  it("refuses keys that would change nothing", () => {
    for (const bad of [
      "constants.ENGINE.UNIT_RADIUS=1",
      "constants.DIRECTOR.NOPE=1",
      "rules.resourceScarcity=2",
      "item.mine.cost=cheap",
      "WAVE_CAP=1",
    ]) {
      expect(() => applyOverrides([bad])).toThrow();
    }
  });

  it("reads a loadout and refuses more than two of an item", () => {
    expect(parseLoadout("mine=2,medkit=1")).toEqual({ mine: 2, medkit: 1 });
    expect(() => parseLoadout("mine=3")).toThrow();
  });

  it("tells a real difference in rates from noise", () => {
    expect(beyondNoise(0.5, 32, 0.6, 32)).toBe(false);
    expect(beyondNoise(0.5, 1000, 0.6, 1000)).toBe(true);
    expect(beyondNoise(0, 16, 0, 16)).toBe(false);
  });

  it("pairs results on the same case and counts the flips", () => {
    const result = (seed: number, won: boolean) =>
      ({
        difficulty: "Clone",
        stage: "late",
        mission: "Default",
        size: 8,
        seed,
        player: "tactical",
        result: won ? "Won" : "Lost",
        deadMarines: won ? 0 : 4,
      }) as SweepResult;
    const before = [result(1, true), result(2, false), result(3, false)];
    const after = [result(1, false), result(2, true)];
    expect(pairUp(before, after, (r) => String(r.seed)).unpaired).toBe(1);
    expect(compareSweeps(before, after)).toContain(
      "| Clone | late | tactical | 2 | 50% | 50% | 0 | +1 / -1 | 2.00 → 2.00 |",
    );
  });
});
