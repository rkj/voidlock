import { describe, it, expect, afterEach } from "vitest";
import { playCampaign } from "@src/harness/CampaignRunner";
import { runMission } from "@src/harness/MissionRun";
import {
  DEFAULT_SWEEP,
  missionSpec,
  sweepCases,
} from "@src/harness/MissionSweep";
import { applyOverrides, resetOverrides } from "@src/harness/overrides";

const bosses = sweepCases({
  ...DEFAULT_SWEEP,
  seeds: 1,
  bossSeeds: 6,
  difficulties: ["Standard"],
  stages: ["boss"],
  players: ["tactical"],
});

const run = (override: string[], seedIndex = 0, simMs = 100) =>
  runMission(
    missionSpec(bosses[seedIndex], applyOverrides(override)),
    simMs,
  );

const hive = (override: string[], seedIndex = 0) =>
  run(override, seedIndex).state?.enemies.find((e) => e.id === "boss-hive");

describe("per-preset mission keys (voidlock-k5zji)", () => {
  afterEach(resetOverrides);

  it("sets the boss hive's health for its own difficulty only", () => {
    const usual = hive([])?.maxHp;
    expect(hive(["rules.Standard.bossHiveHp=550"])?.maxHp).toBe(550);
    expect(hive(["rules.Clone.bossHiveHp=550"])?.maxHp).toBe(usual);
  });

  it("moves the boss room nearer when its walking distance is limited", () => {
    const moved = bosses.some((_, i) => {
      const before = hive([], i)?.pos;
      const after = hive(["rules.Standard.bossRoomMaxSteps=0"], i)?.pos;
      return before?.x !== after?.x || before?.y !== after?.y;
    });
    expect(moved).toBe(true);
  });

  it("sends the waves sooner with a shorter turn", () => {
    const spawned = (override: string[]) =>
      Object.values(run(override, 0, 8000).data.spawned).reduce(
        (a, b) => a + b,
        0,
      );
    expect(spawned(["rules.Standard.turnDurationMs=1000"])).toBeGreaterThan(
      spawned([]),
    );
  });

  it("carries the keys into a campaign's missions", () => {
    const firstFight = (override: string[]) =>
      playCampaign(
        { difficulty: "Ironman", player: "tactical", seed: 3 },
        1,
        200_000,
        applyOverrides(override),
      ).nodes[0];
    const usual = firstFight([]);
    resetOverrides();
    expect(firstFight(["rules.turnDurationMs=200"])).not.toEqual(usual);
  }, 120000);
});
