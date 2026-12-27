import { describe, it, expect } from "vitest";
import { MissionType } from "@src/shared/types";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";

// voidlock-gk76r: the last data objective went to whoever was free first, so
// the Heavy set off across the map while a faster soldier stood idle.
describe("voidlock-gk76r: speed counts when a data objective is given out", () => {
  const start = () =>
    makeEngine({
      map: makeFloorMap(20, 4, {
        spawnPoints: [],
        extraction: { x: 0, y: 0 },
        squadSpawns: [{ x: 1, y: 1 }],
        objectives: [{ id: "disk", kind: "Recover", targetCell: { x: 18, y: 1 } }],
      }),
      missionType: MissionType.Default,
      squadConfig: {
        soldiers: [{ archetypeId: "heavy" }, { archetypeId: "medic" }],
        inventory: {},
      },
    });

  it("sends the faster soldier though the slow one is nearer", () => {
    const engine = start();
    engine.clearEnemies();
    const [heavy, medic] = engine.getRawState().units;
    heavy.pos = { x: 6.5, y: 1.5 };
    medic.pos = { x: 4.5, y: 1.5 };
    engine.revealCells(["18,1"]);
    for (let i = 0; i < 5; i++) engine.update(100);

    const units = engine.getState().units;
    expect(units[1].activeCommand?.type).toBe("PICKUP");
    expect(units[0].activeCommand?.type).not.toBe("PICKUP");
  });
});
