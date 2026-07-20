import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import {
  MapDefinition,
  CellType,
  UnitState,
  MissionType,
} from "@src/shared/types";

describe("Artifact Burden Regression", () => {
  const mockMap: MapDefinition = {
    width: 10,
    height: 10,
    cells: [],
    spawnPoints: [],
    extraction: { x: 9, y: 9 },
    objectives: [
      { id: "artifact-0", kind: "Recover", targetCell: { x: 2, y: 2 } },
    ],
  };

  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 10; x++) {
      mockMap.cells.push({ x, y, type: CellType.Floor });
    }
  }

  it("should reduce unit speed and accuracy when an artifact is picked up", () => {
    const engine = makeEngine({
      map: mockMap,
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    });

    const unit = engine.getRawState().units[0];
    const initialSpeed = unit.stats.speed;
    const initialAccuracy = unit.stats.accuracy;

    // Teleport unit to objective
    unit.pos = { x: 2.5, y: 2.5 };
    unit.state = UnitState.Idle;

    // First update starts collection
    engine.update(100);
    let updatedUnit = engine.getState().units[0];
    expect(updatedUnit.state).toBe(UnitState.Channeling);
    expect(updatedUnit.channeling?.action).toBe("Pickup");

    // Advance time to complete collection (default 5000ms * (30/speed) = 5000 * (30/20) = 7500ms)
    // Actually speed of assault is 20 (0.66 tiles/s)
    engine.update(8000);

    updatedUnit = engine.getState().units[0];
    // Since voidlock-sfdxw the carrier heads for extraction as soon as all
    // objectives are secured, so it may already be Moving here.
    expect(updatedUnit.carriedObjectiveId).toBe("artifact-0");

    // Check stats
    // artifact_heavy: speedBonus: -10, accuracyBonus: -15
    expect(updatedUnit.stats.speed).toBe(initialSpeed - 10);
    // accuracy is a bit more complex as it depends on active weapon, but it should be lower
    expect(updatedUnit.stats.accuracy).toBeLessThan(initialAccuracy);
  });

  it("should drop the artifact and restore stats when unit dies", () => {
    const engine = makeEngine({
      map: mockMap,
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    });

    let unit = engine.getRawState().units[0];
    const initialSpeed = unit.stats.speed;

    // Teleport unit to objective
    unit.pos = { x: 2.5, y: 2.5 };
    unit.state = UnitState.Idle;

    // Complete collection
    engine.update(100);
    engine.update(8000);

    unit = engine.getRawState().units[0];
    expect(unit.carriedObjectiveId).toBe("artifact-0");
    expect(unit.stats.speed).toBe(initialSpeed - 10);

    // Kill unit (it may already be en route to extraction since
    // voidlock-sfdxw — the drop lands wherever it dies).
    const deathCell = { x: Math.floor(unit.pos.x), y: Math.floor(unit.pos.y) };
    unit.hp = 0;
    engine.update(100);

    unit = engine.getRawState().units[0];
    expect(unit.state).toBe(UnitState.Dead);
    expect(unit.carriedObjectiveId).toBeUndefined();

    const obj = engine.getState().objectives.find((o) => o.id === "artifact-0");
    expect(obj?.state).toBe("Pending");
    expect(obj?.targetCell).toEqual(deathCell);
  });

  it("should win ExtractArtifacts mission only if artifact is extracted", () => {
    const engine = makeEngine({
      map: mockMap,
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
      missionType: MissionType.Default,
    });

    let unit = engine.getRawState().units[0];

    // Teleport unit to objective
    unit.pos = { x: 2.5, y: 2.5 };
    unit.state = UnitState.Idle;

    // Complete collection
    engine.update(100);
    engine.update(8000);
    unit = engine.getRawState().units[0];
    expect(unit.carriedObjectiveId).toBe("artifact-0");

    // Teleport to extraction. The carrier is already delivering (Moving,
    // since voidlock-sfdxw), so clear the in-flight movement to simulate a
    // clean arrival rather than leaving a stale path.
    unit.pos = { x: 9.5, y: 9.5 };
    unit.path = undefined;
    unit.targetPos = undefined;
    unit.state = UnitState.Idle;
    unit.activeCommand = undefined;
    engine.update(100);
    engine.update(16000); // Increased from 8000 to account for artifact speed penalty (duration = 15000ms)

    expect(engine.getState().status).toBe("Won");
  });
});
