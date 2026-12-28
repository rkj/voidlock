import { describe, it, expect, afterEach } from "vitest";
import { MISSION_SCALING } from "@src/engine/config/GameConstants";
import { Graph } from "@src/engine/Graph";
import { Pathfinder } from "@src/engine/Pathfinder";
import { CellType, MissionType } from "@src/shared/types";
import { startCampaignMission } from "@tests/helpers/CampaignMissionFactory";

/** MISSION_SCALING as the sweep's --override changes it. */
const tune = MISSION_SCALING as unknown as Record<string, number>;
afterEach(() => (tune.SEARCH_PICKUPS_NEAR_EXTRACTION = 0));

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

/** Each artifact's walk to extraction, and the walks of every floor cell. */
function artifactWalks(seed: number) {
  const { map, engine } = startCampaignMission({
    seed,
    mission: MissionType.ExtractArtifacts,
    size: 12,
  });
  const doors = new Map(map.doors?.map((d) => [d.id, d]));
  const steps = new Pathfinder(new Graph(map), doors).walkingSteps([
    map.extraction!,
  ]);
  const walk = (c: { x: number; y: number }) => steps.get(`${c.x},${c.y}`)!;
  return {
    limit: map.width + 2,
    artifacts: engine
      .getState()
      .objectives.filter((o) => o.id.startsWith("artifact"))
      .map((o) => walk(o.targetCell!)),
    floors: map.cells.filter((c) => c.type === CellType.Floor).map(walk),
  };
}

describe("voidlock-4pcco: Search pickups near extraction, a switch", () => {
  it("is off by default, and some artifacts are then a long walk away", () => {
    expect(MISSION_SCALING.SEARCH_PICKUPS_NEAR_EXTRACTION).toBe(0);
    const far = SEEDS.map(artifactWalks).filter((m) =>
      m.artifacts.some((walk) => walk > m.limit),
    );
    expect(far.length).toBeGreaterThan(0);
  });

  it("when on, keeps every artifact within map width + 2 steps, same count", () => {
    const counts = SEEDS.map((seed) => artifactWalks(seed).artifacts.length);
    tune.SEARCH_PICKUPS_NEAR_EXTRACTION = 1;
    const near = SEEDS.map(artifactWalks);
    expect(near.map((m) => m.artifacts.length)).toEqual(counts);
    for (const mission of near) {
      // These maps have far more near cells than the mission has artifacts
      for (const walk of mission.artifacts) {
        expect(walk).toBeLessThanOrEqual(mission.limit);
      }
    }
  });
});
