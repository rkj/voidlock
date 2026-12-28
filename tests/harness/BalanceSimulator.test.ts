import { describe, it, expect } from "vitest";
import {
  parseOptions,
  runSimulation,
  DEFAULT_OPTIONS,
} from "@src/harness/BalanceSimulator";
import { MissionType } from "@src/shared/types";

describe("BalanceSimulator (voidlock-k4lp6)", () => {
  describe("parseOptions", () => {
    it("applies defaults with no flags", () => {
      expect(parseOptions([])).toEqual(DEFAULT_OPTIONS);
    });

    it("parses flags", () => {
      const opts = parseOptions([
        "--seed",
        "42",
        "--iterations",
        "5",
        "--size",
        "10",
        "--mission",
        MissionType.DestroyHive,
        "--timeout-minutes",
        "2",
        "--json",
      ]);
      expect(opts).toEqual({
        seed: 42,
        iterations: 5,
        size: 10,
        mission: MissionType.DestroyHive,
        timeoutMinutes: 2,
        json: true,
      });
    });

    it("rejects invalid values", () => {
      expect(() => parseOptions(["--seed", "abc"])).toThrow("Invalid --seed");
      expect(() => parseOptions(["--mission", "Nope"])).toThrow(
        "Unknown mission",
      );
    });
  });

  it("is reproducible: same base seed yields identical run records", () => {
    const options = {
      ...DEFAULT_OPTIONS,
      seed: 7,
      iterations: 1,
      json: true,
      // Two whole missions on a small map for at most a simulated minute each:
      // enough to diverge if a run were not deterministic, and well inside the
      // test's time limit on a busy machine (voidlock-balance-timeout-6ol5w)
      size: 6,
      timeoutMinutes: 1,
    };
    const a = runSimulation(options);
    const b = runSimulation(options);
    expect(a.runs).toEqual(b.runs);
    // Per-iteration seeds derive from the base seed.
    expect(a.runs[0].seed).toBe(7);
    expect(a.runs[0].result).toMatch(/^(Won|Lost|Timeout)$/);
    expect(a.wins + a.losses + a.timeouts).toBe(options.iterations);
    // Two whole missions take a few seconds, more than vitest's 5 s on a loaded
    // worker (voidlock-x0tzm)
  }, 60_000);
});
