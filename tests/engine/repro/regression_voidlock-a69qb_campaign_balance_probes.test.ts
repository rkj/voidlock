import { afterEach, expect, it } from "vitest";
import { GameGrid } from "@src/engine/GameGrid";
import { LineOfSight } from "@src/engine/LineOfSight";
import { Pathfinder } from "@src/engine/Pathfinder";
import { missionTuning } from "@src/engine/campaign/DifficultyPresets";
import { EventManager } from "@src/engine/campaign/EventManager";
import { DIRECTOR, MISSION_SCALING } from "@src/engine/config/GameConstants";
import { applyOverrides, resetOverrides } from "@src/harness/overrides";
import { CampaignNodeSchema } from "@src/shared/schemas/campaign";
import { PRNG } from "@src/shared/PRNG";
import { EnemyType, MissionType } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";
import { firstAccessible, newCampaign } from "@tests/engine/campaign/helpers";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";

const director = { ...DIRECTOR };
const scaling = { ...MISSION_SCALING };
afterEach(() => {
  resetOverrides();
  Object.assign(DIRECTOR, director);
  Object.assign(MISSION_SCALING, scaling);
});

function roomMap(width: number, height: number) {
  const map = makeFloorMap(width, height, {
    squadSpawn: { x: 0, y: 0 },
    extraction: { x: 0, y: 0 },
    spawnPoints: [],
  });
  map.cells.forEach((cell) => { cell.roomId = "room-main"; });
  return map;
}

it("prefers one map width by default and supports the legacy width-plus-two override", () => {
  const map = roomMap(8, 8);
  const run = (seed: number) => {
    return makeEngine({
      map, seed, campaignNodeId: "node-3-0", missionType: MissionType.ExtractArtifacts,
      startingPoints: 0,
      squadConfig: { soldiers: [{ archetypeId: "assault" }, { archetypeId: "assault" }], inventory: {} },
    }).getRawState().objectives.flatMap(({ targetCell }) =>
      targetCell ? [targetCell.x + targetCell.y] : [],
    );
  };
  const seeds = Array.from({ length: 16 }, (_, index) => index + 1);
  expect(MISSION_SCALING.SEARCH_PICKUPS_WITHIN_MAP_WIDTH).toBe(1);
  for (const seed of seeds) {
    const distances = run(seed);
    expect(distances).toHaveLength(2);
    expect(Math.max(...distances)).toBeLessThanOrEqual(8);
  }

  applyOverrides(["constants.MISSION_SCALING.SEARCH_PICKUPS_WITHIN_MAP_WIDTH=0"]);
  const legacy = seeds.flatMap(run);
  expect(Math.max(...legacy)).toBeGreaterThan(8);
  expect(Math.max(...legacy)).toBeLessThanOrEqual(10);
});

it("reduces only the point budget of a proven event ambush", () => {
  const { state } = newCampaign("Standard");
  const node = firstAccessible(state);
  node.type = "Event";
  const result = new EventManager().applyEventChoice({
    state, nodeId: node.id, prng: new PRNG(3),
    choice: { label: "Rescue", risk: { chance: 1, ambush: true } },
  });
  expect(result.ambush).toBe(true);
  expect(node.type).toBe("Combat");
  expect(node.missionType).toBe(MissionType.DestroyHive);
  const map = roomMap(8, 8);
  const run = (eventAmbush: boolean) => makeEngine({
    map, seed: 5, missionType: MissionType.DestroyHive, campaignNodeId: "node-3-0",
    nodeType: "Combat", startingPoints: 4,
    tuning: missionTuning(state.rules, eventAmbush ? CampaignNodeSchema.parse(node) : undefined),
  }).getRawState().enemies;
  expect(run(true).filter((enemy) => enemy.type !== EnemyType.Hive)).toHaveLength(4);
  Object.assign(DIRECTOR, { EVENT_AMBUSH_OPENING_REDUCTION: 2 });
  expect(run(true).filter((enemy) => enemy.type !== EnemyType.Hive)).toHaveLength(2);
  expect(run(false).filter((enemy) => enemy.type !== EnemyType.Hive)).toHaveLength(4);
  const hiveHp = (enemies: ReturnType<typeof run>) =>
    enemies.find((enemy) => enemy.type === EnemyType.Hive)?.hp;
  expect(hiveHp(run(true))).toBeGreaterThan(0);
  expect(hiveHp(run(true))).toBe(hiveHp(run(false)));
});

it("places opening enemies and the hive out of sight and uses farthest cells if necessary", () => {
  Object.assign(DIRECTOR, { OPENING_CONTACT_MIN_STEPS: 6 });
  const map = roomMap(10, 4);
  map.walls = [0, 1, 2].map((y) => ({ p1: { x: 6, y }, p2: { x: 6, y: y + 1 } }));
  const run = (input: typeof map) => makeEngine({
    map: input, seed: 5, missionType: MissionType.DestroyHive, campaignNodeId: "node-3-0",
    nodeType: "Combat", startingPoints: 3,
  }).getRawState().enemies;
  const graph = new GameGrid(map).getGraph();
  const los = new LineOfSight(graph, new Map());
  const deployment = { x: 0, y: 0 };
  const steps = new Pathfinder(graph, new Map()).walkingSteps([deployment]);
  const enemies = run(map);
  expect(enemies).toHaveLength(4);
  expect(enemies.some(({ type }) => type === EnemyType.Hive)).toBe(true);
  for (const { pos } of enemies) {
    expect(steps.get(`${Math.floor(pos.x)},${Math.floor(pos.y)}`)).toBeGreaterThan(6);
    expect(los.hasLineOfSight(cellCenter(deployment), pos)).toBe(false);
  }
  const fallback = run(roomMap(10, 1));
  expect(fallback).toHaveLength(4);
  expect(fallback.map(({ pos }) => Math.floor(pos.x))).toEqual([9, 9, 9, 9]);
});
