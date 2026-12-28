import { describe, it, expect } from "vitest";
import { HIVE } from "@src/engine/config/GameConstants";
import { Graph } from "@src/engine/Graph";
import { LineOfSight } from "@src/engine/LineOfSight";
import { Pathfinder } from "@src/engine/Pathfinder";
import { EnemyType, MissionType } from "@src/shared/types";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { MapUtils } from "@src/shared/utils/MapUtils";
import { startCampaignMission } from "@tests/helpers/CampaignMissionFactory";

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

/** Where the boss hive is, and the walk to the nearest cell that can fire on it. */
function boss(seed: number, bossRoomMaxSteps?: number) {
  const { map, engine } = startCampaignMission({
    seed,
    mission: MissionType.DestroyHive,
    node: "Boss",
    size: 12,
    tuning:
      bossRoomMaxSteps === undefined ? undefined : { bossRoomMaxSteps },
  });
  const hive = engine.getState().enemies.find((e) => e.type === EnemyType.Hive)!;
  const graph = new Graph(map);
  const doors = new Map(map.doors?.map((d) => [d.id, d]));
  const open = new Map(
    map.doors?.map((d) => [d.id, { ...d, state: "Open" as const }]),
  );
  const steps = new Pathfinder(graph, doors).walkingSteps(
    MapUtils.getSquadSpawns(map),
  );
  const los = new LineOfSight(graph, open);
  const walks = map.cells.flatMap((cell) => {
    const walk = steps.get(`${cell.x},${cell.y}`);
    const at = { x: cell.x + 0.5, y: cell.y + 0.5 };
    const fires =
      !MathUtils.sameCellPosition(cell, hive.pos) &&
      MathUtils.getDistance(at, hive.pos) <= HIVE.BOSS_FIRING_RANGE &&
      los.hasLineOfFire(at, hive.pos);
    return walk !== undefined && fires ? [walk] : [];
  });
  return {
    pos: hive.pos,
    walk: Math.min(...walks),
    objectives: engine.getState().objectives.map((o) => o.id),
  };
}

describe("voidlock-a8bxd: a preset can limit the walk to the boss room", () => {
  const free = SEEDS.map((seed) => boss(seed));

  it("has no limit without one: some boss rooms are over 8 steps away", () => {
    expect(free.some((m) => m.walk > 8)).toBe(true);
  });

  it("a limit no room exceeds changes nothing", () => {
    expect(SEEDS.map((seed) => boss(seed, 999))).toEqual(free);
  });

  it("puts the hive within the limit, keeping the other objectives", () => {
    const limited = SEEDS.map((seed) => boss(seed, 8));
    for (const [i, mission] of limited.entries()) {
      expect(mission.walk).toBeLessThanOrEqual(8);
      expect(mission.objectives).toEqual(free[i].objectives);
    }
  });

  it("falls back to the nearest boss rooms when none is within it", () => {
    for (const [i, mission] of SEEDS.map((seed) => boss(seed, 0)).entries()) {
      expect(mission.walk).toBeLessThanOrEqual(boss(SEEDS[i], 8).walk);
    }
  });
});
