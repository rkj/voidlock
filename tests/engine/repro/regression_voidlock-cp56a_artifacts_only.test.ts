import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { MissionType } from "@src/shared/types";

describe("voidlock-cp56a: Search & Recover requires only the artifacts", () => {
  const map = {
    ...makeFloorMap(),
    extraction: { x: 0, y: 0 },
    objectives: [
      { id: "obj-1", kind: "Recover" as const, targetCell: { x: 8, y: 8 } },
    ],
  };

  it.each([undefined, "node-1"])(
    "makes the map's data disk a scrap crate (campaign node %s)",
    (campaignNodeId) => {
      const state = makeEngine({
        map,
        missionType: MissionType.ExtractArtifacts,
        campaignNodeId,
        nodeType: campaignNodeId ? "Combat" : undefined,
        squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
      }).getState();

      expect(state.objectives.map((o) => o.id)).toEqual(["artifact-0"]);
      expect(state.loot.map((l) => [l.itemId, l.pos])).toEqual([
        ["scrap_crate", { x: 8, y: 8 }],
      ]);
    },
  );
});
