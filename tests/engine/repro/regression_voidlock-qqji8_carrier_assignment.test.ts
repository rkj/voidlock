import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { MissionType } from "@src/shared/types";

function setup(soldiers: number) {
  const engine = makeEngine({
    map: makeFloorMap(12, 1, {
      spawnPoints: [],
      squadSpawn: { x: 0, y: 0 },
      extraction: { x: 0, y: 0 },
      objectives: [
        { id: "artifact-1", kind: "Recover", targetCell: { x: 4, y: 0 } },
        { id: "artifact-2", kind: "Recover", targetCell: { x: 7, y: 0 } },
      ],
    }),
    squadConfig: {
      soldiers: [{ archetypeId: "assault" }, { archetypeId: "medic" }].slice(
        0,
        soldiers,
      ),
      inventory: {},
    },
    missionType: MissionType.Default,
  });
  return engine;
}

describe("voidlock-qqji8 [A31]: a carrier cannot hold up an objective", () => {
  it("leaves the second artifact to a soldier with free hands", () => {
    const engine = setup(2);
    const [first] = engine.getRawState().units;
    engine.updateUnit(first.id, {
      carriedObjectiveId: "artifact-1",
      pos: { x: 6.5, y: 0.5 },
    });
    engine.update(60000);

    const state = engine.getRawState();
    expect(state.units[1].state).toBe("Extracted");
    expect(state.objectives.map((o) => o.state)).toEqual([
      "Completed",
      "Completed",
    ]);
  });

  it("extracts when nobody is left who can carry the rest", () => {
    const engine = setup(1);
    engine.update(60000);

    const state = engine.getRawState();
    expect(state.units[0].state).toBe("Extracted");
    expect(state.status).not.toBe("Playing");
  });
});
