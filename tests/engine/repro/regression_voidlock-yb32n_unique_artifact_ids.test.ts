import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockUnit } from "@tests/helpers/MockFactory";
import { MissionType } from "@src/shared/types";

describe("voidlock-yb32n: objective ids are unique", () => {
  it("numbers generated artifacts around the ones the map defines", () => {
    const engine = makeEngine({
      map: makeFloorMap(10, 10, {
        extraction: { x: 0, y: 0 },
        objectives: [
          { id: "artifact-0", kind: "Recover", targetCell: { x: 9, y: 9 } },
        ],
      }),
      missionType: MissionType.ExtractArtifacts,
      squadConfig: {
        soldiers: Array.from({ length: 4 }, () => createMockUnit()),
        inventory: {},
      },
    });

    const ids = engine.getState().objectives.map((o) => o.id);

    expect(ids.length).toBeGreaterThan(1);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
