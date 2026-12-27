import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeCorridorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy } from "@tests/helpers/MockFactory";
import { parseCase, runCase } from "@src/harness/SimulationAudit";
import { EnemyType, MissionType, asEnemyId } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";

describe("voidlock-known-hive-7vp6l: a hive seen earlier", () => {
  it("is hunted once there is nothing left to explore", () => {
    const engine = makeEngine({
      map: makeCorridorMap(6, {
        squadSpawn: { x: 0, y: 0 },
        // The closed door hides the hive from the squad
        doors: [
          {
            id: "door-1",
            segment: [
              { x: 2, y: 0 },
              { x: 3, y: 0 },
            ],
            orientation: "Vertical",
            state: "Closed",
            hp: 100,
            maxHp: 100,
            openDuration: 1,
          },
        ],
      }),
      missionType: MissionType.DestroyHive,
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    });
    engine.clearEnemies();
    const hive = createMockEnemy({
      id: asEnemyId("enemy-hive"),
      type: EnemyType.Hive,
      pos: cellCenter({ x: 5, y: 0 }),
      speed: 0,
      damage: 0,
      attackRange: 0,
    });
    engine.addEnemy(hive);
    engine.updateObjective(engine.getRawState().objectives[0].id, {
      targetEnemyId: hive.id,
      visible: true,
    });
    engine.revealCells(["0,0", "1,0", "2,0", "3,0", "4,0", "5,0"]);

    engine.update(4000);

    expect(engine.getRawState().units[0].pos.x).toBeGreaterThan(2);
  });

  it("replays the audit seed without idle soldiers", () => {
    const result = runCase(
      parseCase(
        "mission=Default,node=Elite,gen=TreeShip,size=12,squad=4,seed=24140,player=ai",
      ),
    );
    expect(result.violations.map((v) => v.kind)).toEqual([]);
  }, 60000);
});
