/**
 * A walk to or from an alien is not cancelled because the walk itself loses
 * sight of it, so a soldier does not turn back and forth every step.
 */
import { describe, expect, it } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import { CommandType, MapGeneratorType, MissionType, UnitState } from "@src/shared/types";

/** A custom mission on the default settings. */
function custom(seed: number) {
  const engine = new CoreEngine({
    map: MapFactory.generate({
      width: 10,
      height: 10,
      type: MapGeneratorType.DenseShip,
      seed,
      spawnPointCount: 3,
    }),
    seed,
    squadConfig: {
      soldiers: ["assault", "medic", "scout", "assault"].map((archetypeId) => ({ archetypeId })),
      inventory: { medkit: 1, frag_grenade: 2 },
    },
    agentControlEnabled: true,
    missionType: MissionType.Default,
    startingThreatLevel: 0,
    baseEnemyCount: 3,
    enemyGrowthPerMission: 1,
  });
  engine.applyCommand({ type: CommandType.START_MISSION });
  return engine;
}

/** The most times any soldier changed what they were doing within a second. */
function busiestSecond(seed: number, until: number) {
  const engine = custom(seed);
  const label = new Map<string, string>();
  const changes = new Map<string, number[]>();
  let worst = 0;
  while (engine.getRawState().status === "Playing" && engine.getRawState().t < until) {
    engine.update(16);
    const { t, units } = engine.getRawState();
    for (const u of units) {
      if (u.state === UnitState.Dead || u.state === UnitState.Extracted) continue;
      const now = u.activePlan?.behavior ?? u.activeCommand?.label;
      if (!now || now === label.get(u.id)) continue;
      label.set(u.id, now);
      const recent = [...(changes.get(u.id) ?? []), t].filter((at) => t - at < 1000);
      changes.set(u.id, recent);
      worst = Math.max(worst, recent.length);
    }
  }
  return worst;
}

describe("plan flicker", () => {
  it("no soldier changes course more than a few times a second", () => {
    expect(busiestSecond(1, 30000)).toBeLessThanOrEqual(4);
  }, 60000);
});
