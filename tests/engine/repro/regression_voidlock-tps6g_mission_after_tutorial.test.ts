import { describe, it, expect } from "vitest";
import { CampaignManager } from "@src/engine/campaign/CampaignManager";
import { MetaManager } from "@src/engine/campaign/MetaManager";
import { missionTuning } from "@src/engine/campaign/DifficultyPresets";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import { squadFrom } from "@src/harness/scenario";
import {
  calculateMapSize,
  calculateSpawnPoints,
} from "@src/shared/campaign_types";
import { CommandType, MissionType, UnitState } from "@src/shared/types";

/**
 * The mission after the tutorial sent the one surviving soldier into a random
 * mission type against the difficulty's full opening and waves, and killed them
 * within half a minute. It is the first real mission a new player sees.
 */

const DIFFICULTIES = ["Simulation", "Clone", "Standard", "Ironman"] as const;

function newCampaign(seed: number, difficulty: string, skipPrologue = false) {
  const storage = new MockStorageProvider();
  const manager = new CampaignManager(storage, new MetaManager(storage));
  manager.startNewCampaign({ seed, difficulty, overrides: { skipPrologue } });
  return manager.getState()!;
}

function afterTutorial(state: ReturnType<typeof newCampaign>) {
  const tutorial = state.nodes.find((n) => n.rank === 0)!;
  return state.nodes.filter((n) => tutorial.connections.includes(n.id));
}

/** The mission as the client launches it, played with no orders. */
function play(seed: number, difficulty: string, soldiers: number) {
  const state = newCampaign(seed, difficulty);
  const node = afterTutorial(state)[0];
  const size = calculateMapSize(node.rank, state.rules.mapGrowthRate);
  const map = MapFactory.generate({
    width: size,
    height: size,
    type: state.rules.mapGeneratorType,
    seed: node.mapSeed,
    spawnPointCount: calculateSpawnPoints(size),
    bonusLootCount: node.bonusLootCount,
  });
  const engine = new CoreEngine({
    map,
    seed: node.mapSeed,
    squadConfig: squadFrom(state.roster.slice(0, soldiers), {
      medkit: 1,
      frag_grenade: 2,
    }),
    agentControlEnabled: true,
    debugOverlayEnabled: false,
    missionType: node.missionType!,
    nodeType: node.type,
    campaignNodeId: node.id,
    missionDepth: node.rank,
    baseEnemyCount: state.rules.baseEnemyCount,
    enemyGrowthPerMission: state.rules.enemyGrowthPerMission,
    tuning: missionTuning(state.rules),
  });
  engine.applyCommand({ type: CommandType.START_MISSION });
  const objectives = engine.getRawState().objectives.length;
  const opening = engine.getRawState().enemies.map((e) => e.type);
  let firstDeath: number | undefined;
  while (engine.getRawState().status === "Playing") {
    engine.update(16);
    const { units, t } = engine.getRawState();
    if (firstDeath === undefined) {
      if (units.some((u) => u.state === UnitState.Dead)) firstDeath = t;
    }
    if (t > 8 * 60 * 1000) break;
  }
  const end = engine.getRawState();
  return { status: end.status, t: end.t, firstDeath, objectives, opening };
}

describe("voidlock-tps6g: the mission after the tutorial", () => {
  it("is the same simple mission on every way out of the tutorial", () => {
    for (const difficulty of DIFFICULTIES) {
      for (let seed = 1; seed <= 20; seed++) {
        for (const node of afterTutorial(newCampaign(seed, difficulty))) {
          expect(node.type).toBe("Combat");
          expect(node.missionType).toBe(MissionType.ExtractArtifacts);
        }
      }
    }
  });

  it("leaves a campaign without the tutorial as it was", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const state = newCampaign(seed, "Standard", true);
      for (const node of afterTutorial(state)) {
        expect(node.id).toMatch(/^node-1-\d$/);
        kinds.add(node.type === "Combat" ? node.missionType! : node.type);
      }
    }
    expect(kinds.size).toBeGreaterThan(3);
  });

  it("asks for one pickup and starts against one mite on any difficulty", () => {
    for (const difficulty of DIFFICULTIES) {
      const mission = play(1, difficulty, 2);
      expect(mission.objectives).toBe(1);
      expect(mission.opening).toEqual(["xeno-mite"]);
    }
  });

  it.each([
    { soldiers: 2, atLeast: 15 },
    { soldiers: 1, atLeast: 11 },
  ])(
    "is won with no orders by $soldiers, and nobody dies in the first minute",
    ({ soldiers, atLeast }) => {
      let won = 0;
      for (let seed = 1; seed <= 16; seed++) {
        const mission = play(seed, "Ironman", soldiers);
        if (mission.status === "Won") won++;
        expect(mission.firstDeath ?? Infinity).toBeGreaterThan(60000);
      }
      expect(won).toBeGreaterThanOrEqual(atLeast);
    },
    60000,
  );
});
