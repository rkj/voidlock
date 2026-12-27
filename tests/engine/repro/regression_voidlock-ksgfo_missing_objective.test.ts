import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { MissionType } from "@src/shared/types";

// No cell belongs to a room and every cell is within the placement distance of
// extraction, so the preferred candidates are all empty
const map = makeFloorMap(2, 2, {
  spawnPoints: [],
  squadSpawn: { x: 0, y: 0 },
  extraction: { x: 1, y: 1 },
});

describe("voidlock-ksgfo [A53]: a mission always gets its defining objective", () => {
  it.each([
    [MissionType.DestroyHive, undefined, "Kill"],
    [MissionType.Default, "Elite", "Kill"],
    [MissionType.Default, "Boss", "Kill"],
    [MissionType.ExtractArtifacts, undefined, "Recover"],
    [MissionType.RecoverIntel, undefined, "Recover"],
  ] as const)("%s %s", (missionType, nodeType, kind) => {
    const engine = makeEngine({
      map,
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
      missionType,
      nodeType,
    });

    expect(engine.getRawState().objectives.some((o) => o.kind === kind)).toBe(
      true,
    );
  });
});
