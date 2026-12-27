import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockUnit } from "@tests/helpers/MockFactory";
import type { CoreEngine } from "@src/engine/CoreEngine";
import { CommandType, MissionType, UnitState } from "@src/shared/types";
import { asLootId, asUnitId } from "@src/shared/types/ids";
import { parseCase, runCase } from "@src/harness/SimulationAudit";

// An artifact is in exactly one place: carried by one unit, or on the floor at
// the objective's cell.

const HOME = { x: 2, y: 2 };
const AWAY = { x: 6, y: 6 };

function places(engine: CoreEngine) {
  const state = engine.getState();
  const objective = state.objectives.find((o) => o.id === "artifact-0");
  return {
    carriers: state.units
      .filter(
        (u) =>
          u.state !== UnitState.Dead && u.carriedObjectiveId === "artifact-0",
      )
      .map((u) => u.id),
    floor: objective?.state === "Pending" ? objective.targetCell : undefined,
    items: state.loot.length,
  };
}

function setup() {
  const engine = makeEngine({
    map: makeFloorMap(10, 10, { spawnPoints: [], extraction: { x: 9, y: 9 } }),
    missionType: MissionType.ExtractArtifacts,
    agentControlEnabled: false,
  });
  engine.clearUnits();
  engine.clearEnemies();
  for (const id of ["u1", "u2"]) {
    engine.addUnit(
      createMockUnit({ id: asUnitId(id), pos: { x: HOME.x + 0.5, y: HOME.y + 0.5 } }),
    );
  }
  const raw = engine as unknown as { state: { objectives: unknown[] } };
  raw.state.objectives = [
    {
      id: "artifact-0",
      kind: "Recover",
      state: "Pending",
      targetCell: HOME,
      carryRequired: true,
      visible: true,
    },
  ];
  return engine;
}

const pickUp = (engine: CoreEngine, unit: string) => {
  engine.applyCommand({
    type: CommandType.PICKUP,
    unitIds: [asUnitId(unit)],
    lootId: asLootId("artifact-0"),
  });
  for (let i = 0; i < 200; i++) engine.update(100);
};

describe("an artifact exists in exactly one place", () => {
  it("leaves its cell when a soldier picks it up", () => {
    const engine = setup();
    pickUp(engine, "u1");
    expect(places(engine)).toEqual({
      carriers: ["u1"],
      floor: undefined,
      items: 0,
    });
  });

  it("is only on the floor after the carrier dies, and can be recovered", () => {
    const engine = setup();
    pickUp(engine, "u1");
    engine.updateUnit("u1", { pos: { x: AWAY.x + 0.5, y: AWAY.y + 0.5 } });
    engine.updateUnit("u1", { hp: 0 });
    engine.update(16);
    expect(places(engine)).toEqual({ carriers: [], floor: AWAY, items: 0 });

    pickUp(engine, "u2");
    expect(places(engine)).toEqual({
      carriers: ["u2"],
      floor: undefined,
      items: 0,
    });
  });

  it("is not taken twice by two soldiers who reach it together", () => {
    const engine = setup();
    engine.applyCommand({
      type: CommandType.PICKUP,
      unitIds: [asUnitId("u1"), asUnitId("u2")],
      lootId: asLootId("artifact-0"),
    });
    for (let i = 0; i < 200; i++) engine.update(100);
    expect(places(engine).carriers).toHaveLength(1);
  });

  it("is taken once by a squad that reaches it together in a mission", () => {
    const result = runCase(
      parseCase(
        "mission=ExtractArtifacts,node=none,gen=Procedural,size=6,squad=4,seed=3839,player=orders",
      ),
    );
    expect(result.violations.filter((v) => v.kind === "unwinnable")).toEqual([]);
  });
});
