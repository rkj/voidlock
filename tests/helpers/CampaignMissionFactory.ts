import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import {
  calculateSpawnPoints,
  type CampaignNodeType,
  type MissionTuning,
} from "@src/shared/campaign_types";
import {
  MapGeneratorType,
  type MissionType,
  type SquadConfig,
} from "@src/shared/types";

const SQUAD: SquadConfig = {
  soldiers: ["assault", "medic", "scout", "heavy"].map((archetypeId) => ({
    archetypeId,
  })),
  inventory: {},
};

/** A campaign mission on a generated map, as the game starts one. */
export function startCampaignMission(options: {
  seed: number;
  mission: MissionType;
  node?: CampaignNodeType;
  size?: number;
  tuning?: MissionTuning;
}) {
  const { seed, mission, node = "Combat", size = 10, tuning } = options;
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
    squadConfig: structuredClone(SQUAD),
    missionType: mission,
    nodeType: node,
    campaignNodeId: "test-node",
    missionDepth: 4,
    tuning,
  });
  return { map, engine };
}
