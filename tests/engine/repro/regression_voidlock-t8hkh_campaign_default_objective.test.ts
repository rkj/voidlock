import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { CommandType, MissionType } from "@src/shared/types";

describe("voidlock-t8hkh: a campaign Default mission has an objective", () => {
  const map = {
    ...makeFloorMap(),
    extraction: { x: 0, y: 0 },
    objectives: [
      { id: "obj-1", kind: "Recover" as const, targetCell: { x: 8, y: 8 } },
      { id: "obj-2", kind: "Recover" as const, targetCell: { x: 8, y: 2 } },
    ],
  };
  const campaign = () =>
    makeEngine({
      map,
      missionType: MissionType.Default,
      campaignNodeId: "node-1",
      nodeType: "Combat",
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    });

  it("requires one Recover objective and leaves other disks as crates", () => {
    const state = campaign().getState();

    expect(state.objectives.map((o) => o.id)).toEqual(["obj-1"]);
    expect(state.loot).toEqual([
      expect.objectContaining({ itemId: "scrap_crate" }),
    ]);
  });

  it("is not won by extracting at once", () => {
    const engine = campaign();
    engine.applyCommand({
      type: CommandType.EXTRACT,
      unitIds: [engine.getState().units[0].id],
    });

    for (let i = 0; i < 1000 && engine.getState().status === "Playing"; i++) {
      engine.update(16);
    }

    expect(engine.getState().status).toBe("Lost");
  });
});
