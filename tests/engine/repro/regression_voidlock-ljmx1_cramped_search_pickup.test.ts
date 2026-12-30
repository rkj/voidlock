import { expect, it } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { Graph } from "@src/engine/Graph";
import { Pathfinder } from "@src/engine/Pathfinder";
import { buildEngineConfig, buildMap, parseCase } from "@src/harness/SimulationAudit";
import { CommandType } from "@src/shared/types";

it.each(["none", "Combat"] as const)("places a reachable artifact for cramped TreeShip seed 5354 (%s)", (node) => {
  const auditCase = parseCase(
    `mission=ExtractArtifacts,node=${node},gen=TreeShip,size=8,squad=4,seed=5354,player=ai,prng=2`,
  );
  const map = buildMap(auditCase);
  const engine = new CoreEngine(buildEngineConfig(auditCase, map));
  engine.applyCommand({ type: CommandType.START_MISSION });

  const state = engine.getRawState();
  const artifacts = state.objectives.filter((objective) => objective.carryRequired);
  expect(artifacts).toHaveLength(1);
  const pickup = artifacts[0].targetCell;
  expect(pickup).toBeDefined();
  const pathfinder = new Pathfinder(new Graph(state.map), new Map(state.map.doors?.map((door) => [door.id, door])));
  const walks = pathfinder.walkingSteps([state.map.extraction!]);
  expect(walks.has(`${pickup!.x},${pickup!.y}`)).toBe(true);
});
