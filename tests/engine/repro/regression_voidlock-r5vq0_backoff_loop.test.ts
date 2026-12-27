import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";
import { AIProfile, EnemyType, MissionType } from "@src/shared/types";

// An alien waits down a side corridor, in sight only from the junction. A
// soldier who backs away from it loses sight of it, walks on to its goal, sees
// it again and backs away again, for ever.

describe("voidlock-r5vq0: a soldier backs away from an alien once", () => {
  // 3 cells off the junction is the retreat profile; 1.9 is close-range kiting
  it.each([3.5, 2.4])("does not repeat the back-off (alien at y %s)", (y) => {
    const row = Array.from({ length: 10 }, (_, x) => ({ x, y: 0 }));
    const side = [1, 2, 3, 4].map((y) => ({ x: 4, y }));
    const engine = makeEngine({
      map: makeFloorMap(10, 5, {
        cells: [...row, ...side].map((c) => ({ ...c, type: "Floor" as const })),
        spawnPoints: [],
        extraction: { x: 0, y: 0 },
        objectives: [
          { id: "disk", kind: "Recover", targetCell: { x: 9, y: 0 } },
        ],
      }),
      missionType: MissionType.Default,
    });
    engine.clearUnits();
    engine.clearEnemies();
    engine.addUnit(
      createMockUnit({
        archetypeId: "medic",
        aiProfile: AIProfile.RETREAT,
        pos: { x: 0.5, y: 0.5 },
      }),
    );
    engine.addEnemy(
      createMockEnemy({
        type: EnemyType.Hive,
        pos: { x: 4.5, y },
        hp: 100_000,
        maxHp: 100_000,
        damage: 0,
        attackRange: 0,
        speed: 0,
      }),
    );

    let backOffs = 0;
    let backing = false;
    for (let i = 0; i < 3000; i++) {
      engine.update(16);
      const now =
        engine.getState().units[0].activeCommand?.label === "Retreating";
      if (now && !backing) backOffs++;
      backing = now;
    }

    expect(backOffs).toBe(1);
  });
});
