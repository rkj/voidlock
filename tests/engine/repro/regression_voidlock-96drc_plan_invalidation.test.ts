import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeCorridorMap } from "@tests/helpers/MapFactory";
import { CommandType } from "@src/shared/types";
import { runCase, parseCase } from "@src/harness/SimulationAudit";

describe("voidlock-96drc: invalidating a plan must not strand the unit's order", () => {
  it("re-issues the pickup after an objective change cancels the walk", () => {
    const map = makeCorridorMap(12, {
      squadSpawn: { x: 0, y: 0 },
      extraction: { x: 0, y: 0 },
      objectives: [
        { id: "obj-a", kind: "Recover", targetCell: { x: 9, y: 0 } },
        { id: "obj-b", kind: "Recover", targetCell: { x: 11, y: 0 } },
      ],
    });
    const engine = makeEngine({
      map,
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    });

    engine.update(208);
    const walking = engine.getRawState().units[0];
    expect(walking.activeCommand?.type).toBe(CommandType.PICKUP);
    expect(walking.activePlan).toBeDefined();

    // Another objective changing state invalidates objective plans (ADR 0056)
    engine.updateObjective("obj-b", { state: "Completed" });
    engine.update(20000);

    const objective = engine
      .getRawState()
      .objectives.find((o) => o.id === "obj-a");
    expect(objective?.state).toBe("Completed");
  });

  it("replays the audit seed without a stranded unit", () => {
    const result = runCase(
      parseCase(
        "mission=Default,node=none,gen=Procedural,size=12,squad=4,seed=1112,player=ai",
      ),
    );
    expect(result.violations.map((v) => v.kind)).toEqual([]);
  }, 60000);
});
