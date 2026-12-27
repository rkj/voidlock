import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";
import { AIProfile, EnemyType } from "@src/shared/types";

// A soldier who sees an enemy within range but has no line of fire moves until
// it has one; it does not stand and watch.

describe("a soldier with no firing line closes in", () => {
  it.each([AIProfile.RUSH, undefined])("%s profile", (profile) => {
    const engine = makeEngine({
      map: makeFloorMap(4, 3, {
        walls: [
          { p1: { x: 2, y: 0 }, p2: { x: 2, y: 1 } },
          { p1: { x: 2, y: 2 }, p2: { x: 2, y: 3 } },
        ],
        doors: [
          {
            id: "door",
            segment: [
              { x: 1, y: 1 },
              { x: 2, y: 1 },
            ],
            orientation: "Vertical",
            state: "Open",
            hp: 100,
            maxHp: 100,
            openDuration: 1000,
          },
        ],
        spawnPoints: [],
        // Nothing left to do but wait here: the squad has seen the whole map and
        // will not extract with a threat beside it
        extraction: { x: 0, y: 1 },
      }),
    });
    engine.clearUnits();
    engine.clearEnemies();
    engine.revealCells(
      [0, 1, 2].flatMap((y) => [0, 1, 2, 3].map((x) => `${x},${y}`)),
    );
    // The centre ray passes the doorway, the footprint clips its frame
    engine.addUnit(
      createMockUnit({ pos: { x: 0.75, y: 1.4 }, aiProfile: profile }),
    );
    engine.addEnemy(
      createMockEnemy({
        type: EnemyType.Hive,
        pos: { x: 3.5, y: 1.4 },
        hp: 1000,
        maxHp: 1000,
        damage: 0,
        attackRange: 0,
        speed: 0,
      }),
    );
    for (let i = 0; i < 600; i++) engine.update(16);
    expect(engine.getState().units[0].lastAttackTime).toBeDefined();
  });
});
