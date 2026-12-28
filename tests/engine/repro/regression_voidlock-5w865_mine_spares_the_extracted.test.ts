/**
 * A soldier who has left the map cannot be hurt, and a mission ends only when
 * every soldier is dead or out (voidlock-ocs91).
 */
import { describe, expect, it } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import { RosterManager } from "@src/engine/campaign/RosterManager";
import { squadFrom } from "@src/harness/scenario";
import { PRNG } from "@src/shared/PRNG";
import { calculateSpawnPoints } from "@src/shared/campaign_types";
import {
  CommandType,
  EnemyType,
  MapGeneratorType,
  MissionType,
  UnitState,
} from "@src/shared/types";

function mission(type: MissionType, seed: number) {
  const size = 6 + (seed % 3);
  const map = MapFactory.generate({
    width: size,
    height: size,
    type: MapGeneratorType.DenseShip,
    seed,
    spawnPointCount: calculateSpawnPoints(size),
  });
  const engine = new CoreEngine({
    map,
    seed,
    squadConfig: squadFrom(RosterManager.generateInitialRoster(new PRNG(seed)), {
      medkit: 1,
      mine: 2,
    }),
    agentControlEnabled: true,
    missionType: type,
    nodeType: "Combat",
  });
  engine.applyCommand({ type: CommandType.START_MISSION });
  return engine;
}

describe("voidlock-5w865: a mine does not reach a soldier who has left", () => {
  it("leaves their health alone", () => {
    const engine = mission(MissionType.Default, 3);
    const state = engine.getRawState();
    const [gone, stayed] = state.units;
    gone.state = UnitState.Extracted;
    stayed.pos = { ...gone.pos };
    const before = [gone.hp, stayed.hp];
    state.mines.push({ id: "m1", pos: { ...gone.pos }, damage: 500, radius: 1, ownerId: stayed.id });
    state.enemies.push({
      id: "e1",
      type: EnemyType.SwarmMelee,
      pos: { ...gone.pos },
      hp: 1000,
      maxHp: 1000,
      speed: 0,
      damage: 0,
      fireRate: 1000,
      accuracy: 0,
      attackRange: 1,
      difficulty: 1,
    } as never);

    engine.update(16);

    const [goneAfter, stayedAfter] = engine.getRawState().units;
    expect(engine.getRawState().mines).toHaveLength(0);
    expect(stayedAfter.hp).toBeLessThan(before[1]);
    expect([goneAfter.hp, goneAfter.state]).toEqual([before[0], UnitState.Extracted]);
  });

  it.each([
    MissionType.Default,
    MissionType.ExtractArtifacts,
    MissionType.RecoverIntel,
    MissionType.EscortVIP,
  ])("%s ends only with every soldier dead or out", (type) => {
    for (const seed of [2, 5, 11]) {
      const engine = mission(type, seed);
      while (engine.getRawState().status === "Playing" && engine.getRawState().t < 480000) {
        engine.update(16);
      }
      const left = engine
        .getRawState()
        .units.filter((u) => u.state !== UnitState.Dead && u.state !== UnitState.Extracted);
      // Only a VIP nobody reached may be left behind.
      expect(left.filter((u) => !u.awaitingRescue)).toEqual([]);
    }
  }, 120000);
});
