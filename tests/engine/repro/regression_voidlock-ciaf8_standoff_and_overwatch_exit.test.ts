import { expect, it } from "vitest";
import { RangedKiteAI } from "@src/engine/ai/RangedKiteAI";
import { GameGrid } from "@src/engine/GameGrid";
import { LineOfSight } from "@src/engine/LineOfSight";
import { Pathfinder } from "@src/engine/Pathfinder";
import { buildMap, parseCase } from "@src/harness/SimulationAudit";
import { PRNG } from "@src/shared/PRNG";
import { AIProfile, CommandType, EnemyType, UnitState } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockGameState, createMockUnit } from "@tests/helpers/MockFactory";

it("Elite seed 24746: a spitter inside preferred range closes through a blocked firing line", () => {
  const replay = parseCase("mission=Default,node=Elite,gen=DenseShip,size=8,squad=4,seed=24746,player=orders,prng=2");
  const map = buildMap(replay);
  const grid = new GameGrid(map);
  const graph = grid.getGraph();
  const doors = new Map(map.doors?.map((door) => [door.id, { ...door, state: "Open" as const }]));
  const los = new LineOfSight(graph, doors);
  const pathfinder = new Pathfinder(graph, doors);
  const enemy = createMockEnemy({
    type: EnemyType.SpitterAcid,
    pos: { x: 3.0332, y: 1.5 },
    attackRange: 6,
  });
  const medic = createMockUnit({ pos: { x: 2.7, y: 4.6466666666666745 } });
  expect(los.hasLineOfSight(enemy.pos, medic.pos)).toBe(true);
  expect(los.hasLineOfFire(enemy.pos, medic.pos)).toBe(false);
  expect(pathfinder.findPath({ x: 3, y: 1 }, { x: 2, y: 4 })?.length).toBeGreaterThan(0);

  new RangedKiteAI().think({
    enemy, state: createMockGameState({ units: [medic], enemies: [enemy] }),
    grid, pathfinder, los, prng: new PRNG(replay.seed),
  });

  expect(enemy.path?.length).toBeGreaterThan(0);
  expect(enemy.targetPos).toBeDefined();
});

it("Boss seed 27473: moving off Overwatch returns the soldier to autonomous control on arrival", () => {
  const engine = makeEngine({
    seed: 27473,
    map: makeFloorMap(10, 10, { spawnPoints: [], squadSpawn: { x: 7, y: 5 }, extraction: undefined }),
    squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
  });
  const unit = () => engine.getRawState().units[0];
  const unitIds = [unit().id];
  engine.applyCommand({ type: CommandType.OVERWATCH_POINT, unitIds, target: cellCenter({ x: 7, y: 5 }) });
  engine.update(64);
  expect(unit().activeCommand?.type).toBe(CommandType.OVERWATCH_POINT);
  expect(unit().aiEnabled).toBe(false);

  engine.applyCommand({ type: CommandType.MOVE_TO, unitIds, target: cellCenter({ x: 2, y: 5 }) });
  expect(unit().aiEnabled).toBe(false);
  for (let tick = 0; tick < 1000 && !unit().aiEnabled; tick++) engine.update(16);

  expect(unit().aiEnabled).toBe(true);
  expect(unit().aiProfile).toBe(AIProfile.RUSH);
  expect(unit().state).not.toBe(UnitState.Dead);
});
