import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { ItemDistributionService } from "@src/engine/managers/ItemDistributionService";
import { runCase, parseCase } from "@src/harness/SimulationAudit";

describe("voidlock-izhj9: one unit is assigned at most one item", () => {
  it("gives two items to two units", () => {
    const engine = makeEngine({
      map: makeFloorMap(10, 10, { spawnPoints: [], squadSpawn: { x: 0, y: 0 } }),
      squadConfig: {
        soldiers: [{ archetypeId: "assault" }, { archetypeId: "medic" }],
        inventory: {},
      },
      // Keep the soldiers from starting a pickup of their own
      agentControlEnabled: false,
    });
    engine.setLoot([
      { id: "loot-1", itemId: "scrap_crate", pos: { x: 2.5, y: 0.5 } },
      { id: "loot-2", itemId: "scrap_crate", pos: { x: 3.5, y: 0.5 } },
    ]);
    engine.revealCells(["2,0", "3,0"]);
    engine.update(16);

    const assignments = new ItemDistributionService().updateItemAssignments(
      engine.getRawState(),
      new Map(),
    );
    const owners = [assignments.get("loot-1"), assignments.get("loot-2")];
    expect(new Set(owners.filter(Boolean)).size).toBe(2);
  });

  it.each([1, 506])(
    "replays audit seed %i without an idle squad",
    (seed) => {
      const result = runCase(
        parseCase(
          `mission=Default,node=none,gen=Procedural,size=8,squad=4,seed=${seed},player=ai`,
        ),
      );
      expect(result.violations.map((v) => v.kind)).toEqual([]);
    },
    60000,
  );
});
