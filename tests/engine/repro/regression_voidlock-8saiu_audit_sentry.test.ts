import { describe, it, expect } from "vitest";
import { buildSquad } from "@src/harness/SimulationAudit";
import { ItemLibrary } from "@src/shared/types";

describe("voidlock-8saiu: the audit squad carried a sentry that is not an item", () => {
  const carried = Object.keys(buildSquad(4).inventory);

  it("carries only real items", () => {
    expect(carried.filter((id) => !ItemLibrary[id])).toEqual([]);
  });

  it("carries a sentry", () => {
    expect(carried.some((id) => ItemLibrary[id]?.action === "Sentry")).toBe(true);
  });
});
