import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";
import { AIProfile, EnemyType, MissionType } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";

// An alien waits down a side corridor, in sight only from the junction. A lone
// soldier who turns back to the squad loses sight of it, walks on to explore,
// sees it again and turns back again, for ever. Balance seed 2879887363 ran
// into this with the boss hive dead and the disk still unclaimed.

/** A soldier exploring east, far from a squad mate who holds at the west end. */
function run() {
  const row = Array.from({ length: 14 }, (_, x) => ({ x, y: 0 }));
  const side = [1, 2, 3, 4].map((y) => ({ x: 8, y }));
  const engine = makeEngine({
    map: makeFloorMap(14, 5, {
      cells: [...row, ...side].map((c) => ({ ...c, type: "Floor" as const })),
      spawnPoints: [],
      extraction: { x: 0, y: 0 },
      objectives: [
        { id: "disk", kind: "Recover", targetCell: { x: 13, y: 0 } },
      ],
    }),
    missionType: MissionType.Default,
  });
  engine.clearUnits();
  engine.clearEnemies();
  engine.addUnit(
    createMockUnit({
      id: asUnitId("lone"),
      aiProfile: AIProfile.RETREAT,
      pos: { x: 6.5, y: 0.5 },
    }),
  );
  engine.addUnit(
    createMockUnit({
      id: asUnitId("mate"),
      pos: { x: 0.5, y: 0.5 },
      aiEnabled: false,
    }),
  );
  engine.addEnemy(
    createMockEnemy({
      type: EnemyType.Hive,
      pos: { x: 8.5, y: 3.5 },
      hp: 100_000,
      maxHp: 100_000,
      damage: 0,
      attackRange: 0,
      speed: 0,
    }),
  );

  let walks = 0;
  let walking = false;
  let closest = Infinity;
  for (let i = 0; i < 4000; i++) {
    engine.update(16);
    const [lone, mate] = engine.getState().units;
    const now = lone.activeCommand?.label === "Grouping Up";
    if (now && !walking) walks++;
    walking = now;
    if (walks > 0) {
      closest = Math.min(closest, Math.abs(lone.pos.x - mate.pos.x));
    }
  }
  return { walks, closest };
}

describe("voidlock-b32jc: a lone soldier groups up once for an alien", () => {
  it("does not turn back for the same alien again", () => {
    expect(run().walks).toBe(1);
  });

  it("finishes the walk after losing sight of the alien", () => {
    expect(run().closest).toBeLessThanOrEqual(5);
  });
});
