import { describe, it, expect } from "vitest";
import { EnemyType, UnitState } from "@src/shared/types";
import { asEnemyId } from "@src/shared/types/ids";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy } from "@tests/helpers/MockFactory";

// voidlock-r5vq0: an AI-ordered pickup waits for nearby aliens. It counted
// ones behind a wall too, so a soldier stood on the data disk for good.
describe("voidlock-r5vq0: an alien nobody can see does not hold up a pickup", () => {
  it("collects the disk with an alien behind the wall", () => {
    // Two corridors with nothing between them
    const cells = [0, 2].flatMap((y) =>
      Array.from({ length: 8 }, (_, x) => ({ x, y, type: "Floor" as const })),
    );
    const engine = makeEngine({
      map: makeFloorMap(8, 3, {
        cells,
        spawnPoints: [],
        squadSpawns: [{ x: 0, y: 0 }],
        extraction: { x: 0, y: 0 },
        objectives: [
          { id: "disk", kind: "Recover", targetCell: { x: 4, y: 0 } },
        ],
      }),
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    });
    engine.clearEnemies();
    engine.addEnemy(
      createMockEnemy({
        id: asEnemyId("walled-off"),
        type: EnemyType.XenoMite,
        pos: { x: 4.5, y: 2.5 },
        state: UnitState.Idle,
        speed: 0,
        damage: 0,
      }),
    );

    const disk = () =>
      engine.getState().objectives.find((o) => o.id === "disk");
    for (let i = 0; i < 300 && disk()?.state !== "Completed"; i++) {
      engine.update(100);
    }

    expect(disk()?.state).toBe("Completed");
  });
});
