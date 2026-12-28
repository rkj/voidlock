import { describe, it, expect } from "vitest";
import {
  armReport,
  cumulative,
  judge,
  mergeRuns,
  type ArmsFile,
  type RunFile,
} from "@src/harness/ArmRunner";
import type { SweepResult } from "@src/harness/MissionSweep";
import { against } from "@src/harness/TargetReport";

function result(seed: number, extra: Partial<SweepResult> = {}): SweepResult {
  return {
    difficulty: "Standard",
    stage: "middle",
    mission: "ExtractArtifacts",
    player: "tactical",
    seed,
    result: "Lost",
    deadMarines: 2,
    extractedMarines: 0,
    progress: "none",
    aliveAt: [],
    spawned: {},
    deliveryMs: {},
    pickupMs: {},
    ...extra,
  } as SweepResult;
}

const won = { result: "Won", extractedMarines: 1 } as const;
const carried = (ms: number) => ({
  pickupMs: { a: 1000 },
  deliveryMs: { a: 1000 + ms },
});

describe("ArmRunner", () => {
  const arms: ArmsFile = {
    arms: [
      { name: "control", overrides: [] },
      {
        name: "burden",
        overrides: ["item.artifact_heavy.speedBonus=-3"],
        accept: [
          [{ metric: "win", atLeast: 15 }],
          [{ metric: "carrySeconds", relative: true, atMost: -0.25 }],
        ],
      },
      {
        name: "cost",
        overrides: ["constants.DIRECTOR.DIFFICULTY_HARD=5"],
      },
    ],
  };

  it("stacks each arm's overrides on those before it", () => {
    expect(cumulative(arms.arms, 2)).toEqual([
      "item.artifact_heavy.speedBonus=-3",
      "constants.DIRECTOR.DIFFICULTY_HARD=5",
    ]);
  });

  it("compares times only on items both arms delivered", () => {
    const before = [result(1, carried(40000)), result(2, carried(90000))];
    const after = [result(1, carried(20000)), result(2)];
    const j = judge(
      { metric: "carrySeconds", relative: true, atMost: -0.25 },
      before,
      after,
    );
    expect(j.met).toBe(true);
    expect(j.before).toEqual({ value: 40, n: 1 });
    expect(j.change).toBe("-50%");
  });

  it("marks a step's thresholds met or not", () => {
    const run: RunFile = {
      arms: {
        control: {
          commit: "abc",
          overrides: [],
          results: [result(1, carried(40000)), result(2)],
        },
        burden: {
          commit: "abc",
          overrides: ["item.artifact_heavy.speedBonus=-3"],
          results: [result(1, { ...won, ...carried(10000) }), result(2, won)],
        },
      },
    };
    const text = armReport(arms, run);
    expect(text).toContain("## burden against control");
    expect(text).toContain("**Acceptance: MET.**");
    expect(text).toContain("0.0% (2) | 100.0% (2) | +100.0 | met");
  });

  it("joins shards and refuses shards of different settings", () => {
    const shard = (seed: number, commit = "abc"): RunFile => ({
      arms: {
        control: { commit, overrides: [], results: [result(seed)] },
      },
    });
    expect(
      mergeRuns([shard(1), shard(2)]).arms.control.results.map((r) => r.seed),
    ).toEqual([1, 2]);
    expect(() => mergeRuns([shard(1), shard(2, "def")])).toThrow();
  });
});

describe("TargetReport", () => {
  it("says how far a value is outside its range", () => {
    expect(against(93, [89, 95])).toBe("93 (89–95) ok");
    expect(against(60, [89, 95])).toBe("60 (89–95) -29");
    expect(against(1.86, [0.4, 0.65], 2)).toBe("1.86 (0.4–0.65) +1.21");
  });
});
