import { describe, it, expect } from "vitest";
import { buildSquad, OrderPlayer } from "@src/harness/SimulationAudit";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { CommandType, ItemLibrary } from "@src/shared/types";
import type { Command } from "@src/shared/types";

describe("voidlock-8saiu: the audit squad carried a sentry that is not an item", () => {
  const carried = Object.keys(buildSquad(4).inventory);

  it("carries only real items", () => {
    expect(carried.filter((id) => !ItemLibrary[id])).toEqual([]);
  });

  it("carries a sentry", () => {
    expect(carried.some((id) => ItemLibrary[id]?.action === "Sentry")).toBe(true);
  });
});

describe("voidlock-8saiu: the audit's random player builds the sentry", () => {
  it("builds it with its first order", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const engine = makeEngine({
        map: makeFloorMap(12, 12),
        squadConfig: buildSquad(4),
        seed,
      });
      const player = new OrderPlayer(seed, 1);
      let first: Command[] = [];
      while (first.length === 0) {
        engine.update(16);
        first = player.orders(engine.getState());
      }
      expect(first[0]).toMatchObject({
        type: CommandType.USE_ITEM,
        itemId: "autocannon",
      });
      for (const cmd of first) engine.applyCommand(cmd);
      engine.update(8000);
      expect(engine.getState().turrets).toHaveLength(1);
    }
  });
});
