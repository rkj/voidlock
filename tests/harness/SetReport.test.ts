import { describe, it, expect } from "vitest";
import type { SweepResult } from "@src/harness/MissionSweep";
import { lossKind } from "@src/harness/SetReport";

const lost = (extra: Partial<SweepResult>) =>
  ({
    result: "Lost",
    extractedMarines: 0,
    pickupMs: {},
    deliveryMs: {},
    ...extra,
  }) as SweepResult;

describe("SetReport loss kinds", () => {
  it("tells a wipe before any pickup from a retreat", () => {
    expect(lossKind(lost({}))).toBe("Squad wiped before any pickup");
    expect(lossKind(lost({ extractedMarines: 2 }))).toBe(
      "Left before any pickup",
    );
  });

  it("counts a carrier as killed when a pickup was never delivered", () => {
    expect(lossKind(lost({ pickupMs: { a: 1 } }))).toBe(
      "Nothing delivered, a carrier killed, squad wiped",
    );
    const some = { pickupMs: { a: 1, b: 2 }, deliveryMs: { a: 3 } };
    expect(lossKind(lost({ ...some, extractedMarines: 1 }))).toBe(
      "Some delivered, a carrier killed, someone got out",
    );
    expect(lossKind(lost({ pickupMs: { a: 1 }, deliveryMs: { a: 2 } }))).toBe(
      "Some delivered, no carrier killed, squad wiped",
    );
  });

  it("puts the time limit first", () => {
    expect(lossKind(lost({ result: "Timeout" }))).toBe("Time limit");
  });
});
