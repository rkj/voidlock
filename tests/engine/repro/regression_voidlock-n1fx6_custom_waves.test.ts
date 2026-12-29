/**
 * voidlock-n1fx6, voidlock-a80gg: Base Wave Size and Wave Growth in custom
 * mission setup did nothing, because a custom mission takes no budget from
 * them. They shape its waves; at their defaults the waves are as before.
 */
import { describe, it, expect } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { MissionType } from "@src/shared/types";

type Values = {
  baseEnemyCount?: number;
  enemyGrowthPerMission?: number;
  campaignNodeId?: string;
};

/** Points each of the first `waves` waves spent, and how many aliens it was. */
function runWaves(
  values: Values,
  waves = 4,
): { points: number[]; aliens: number[] } {
  const engine = new CoreEngine({
    map: makeFloorMap(12, 12, {
      spawnPoints: [{ id: "vent", pos: { x: 11, y: 11 }, radius: 0 }],
      squadSpawns: [{ x: 0, y: 0 }],
      extraction: { x: 6, y: 0 },
      objectives: [{ id: "obj", kind: "Recover", targetCell: { x: 6, y: 6 } }],
    }),
    seed: 7,
    squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    agentControlEnabled: false,
    debugOverlayEnabled: false,
    missionType: MissionType.Default,
    ...values,
  });
  const seen = new Map<string, number>();
  const points: number[] = [];
  const aliens: number[] = [];
  const total = () => [...seen.values()].reduce((a, b) => a + b, 0);
  for (let wave = 1; wave <= waves; wave++) {
    const before = { aliens: seen.size, points: total() };
    // Waves come every ten seconds
    for (let tick = 0; tick < 625; tick++) {
      engine.update(16);
      for (const enemy of engine.getState().enemies) {
        seen.set(enemy.id, enemy.difficulty);
      }
    }
    expect(engine.getState().status).toBe("Playing");
    points.push(total() - before.points);
    aliens.push(seen.size - before.aliens);
  }
  return { points, aliens };
}

const spent = (values: Values) => runWaves(values).points;

const DEFAULTS = { baseEnemyCount: 3, enemyGrowthPerMission: 1 };

describe("voidlock-n1fx6: Base Wave Size in a custom mission", () => {
  it("leaves the waves as they were at its default", () => {
    expect(spent(DEFAULTS)).toEqual([1, 2, 3, 4]);
    expect(spent({})).toEqual([1, 2, 3, 4]);
  });

  it("adds a point to every wave for each one above the default", () => {
    expect(spent({ ...DEFAULTS, baseEnemyCount: 5 })).toEqual([3, 4, 5, 6]);
  });

  it("fills the five aliens a wave holds at the top of the slider", () => {
    const big = runWaves({ ...DEFAULTS, baseEnemyCount: 20 });
    expect(big.aliens).toEqual([5, 5, 5, 5]);
  });

  it("takes from every wave below the default", () => {
    expect(spent({ ...DEFAULTS, baseEnemyCount: 1 })).toEqual([0, 0, 1, 2]);
  });
});

describe("voidlock-a80gg: Wave Growth in a custom mission", () => {
  it("sets how much larger each later wave is", () => {
    expect(spent({ ...DEFAULTS, enemyGrowthPerMission: 2 })).toEqual([
      1, 3, 5, 7,
    ]);
    expect(spent({ ...DEFAULTS, enemyGrowthPerMission: 0.5 })).toEqual([
      1, 1, 2, 2,
    ]);
    expect(spent({ ...DEFAULTS, enemyGrowthPerMission: 0.1 })).toEqual([
      1, 1, 1, 1,
    ]);
  });
});

describe("voidlock-n1fx6: campaign waves", () => {
  it("do not change with the two values", () => {
    const node = { campaignNodeId: "node-0-0" };
    expect(
      spent({ ...node, baseEnemyCount: 20, enemyGrowthPerMission: 5 }),
    ).toEqual([1, 1, 2, 2]);
  });
});
