import { describe, it, expect, beforeEach } from "vitest";
import type { CoreEngine } from "@src/engine/CoreEngine";
import { CommandType, UnitState } from "@src/shared/types";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { asWorldPos } from "@src/shared/types/geometry";

// voidlock-z943w: any manual command set aiEnabled=false permanently — a
// unit ordered onto an objective cell would idle there forever without
// collecting it, and never auto-extract, until an explicit RESUME_AI.
// Finite manual actions (MOVE_TO, doors, pickup, item use) must hand
// control back to the AI once they complete; deliberate holds (STOP,
// OVERWATCH_POINT) and pure policy changes (SET_ENGAGEMENT) must not.
describe("Regression voidlock-z943w: manual commands hand control back to the AI", () => {
  let engine: CoreEngine;

  beforeEach(() => {
    engine = makeEngine({
      map: makeFloorMap(10, 10, { spawnPoints: [], extraction: undefined }),
      squadConfig: {
        soldiers: [{ archetypeId: "assault" }],
        inventory: {},
      },
    });
  });

  function unit() {
    return engine.getState().units[0];
  }

  it("re-enables AI after a manual MOVE_TO completes", () => {
    expect(unit().aiEnabled).toBe(true);

    engine.applyCommand({
      type: CommandType.MOVE_TO,
      unitIds: [unit().id],
      target: asWorldPos({ x: 2.5, y: 0.5 }),
    });
    engine.update(100);
    // While the move is in progress the unit is under manual control.
    expect(unit().aiEnabled).toBe(false);

    // Run until the move completes and the queued RESUME_AI fires.
    for (let i = 0; i < 200 && unit().aiEnabled === false; i++) {
      engine.update(100);
    }
    expect(unit().state).not.toBe(UnitState.Moving);
    expect(unit().aiEnabled).toBe(true);
  });

  it("keeps AI disabled after STOP even once idle", () => {
    engine.applyCommand({
      type: CommandType.MOVE_TO,
      unitIds: [unit().id],
      target: asWorldPos({ x: 2.5, y: 0.5 }),
    });
    engine.update(100);
    engine.applyCommand({ type: CommandType.STOP, unitIds: [unit().id] });
    for (let i = 0; i < 50; i++) {
      engine.update(100);
    }
    expect(unit().state).toBe(UnitState.Idle);
    expect(unit().aiEnabled).toBe(false);
  });

  it("SET_ENGAGEMENT does not seize manual control of an autonomous unit", () => {
    expect(unit().aiEnabled).toBe(true);
    engine.applyCommand({
      type: CommandType.SET_ENGAGEMENT,
      unitIds: [unit().id],
      mode: "IGNORE",
    });
    expect(unit().aiEnabled).toBe(true);
    expect(unit().engagementPolicy).toBe("IGNORE");
  });

  it("SET_ENGAGEMENT does not re-enable AI on a manually held unit", () => {
    engine.applyCommand({ type: CommandType.STOP, unitIds: [unit().id] });
    expect(unit().aiEnabled).toBe(false);
    engine.applyCommand({
      type: CommandType.SET_ENGAGEMENT,
      unitIds: [unit().id],
      mode: "AVOID",
    });
    expect(unit().aiEnabled).toBe(false);
    expect(unit().engagementPolicy).toBe("AVOID");
  });

  it("does not auto-resume when the unit was already under manual control", () => {
    engine.applyCommand({ type: CommandType.STOP, unitIds: [unit().id] });
    expect(unit().aiEnabled).toBe(false);
    engine.applyCommand({
      type: CommandType.MOVE_TO,
      unitIds: [unit().id],
      target: asWorldPos({ x: 2.5, y: 0.5 }),
    });
    for (let i = 0; i < 200 && unit().state !== UnitState.Idle; i++) {
      engine.update(100);
    }
    engine.update(100);
    expect(unit().aiEnabled).toBe(false);
  });

  it("a unit ordered onto an objective cell collects it after arriving", () => {
    engine = makeEngine({
      map: makeFloorMap(10, 10, {
        spawnPoints: [],
        extraction: undefined,
        objectives: [{ id: "disk-1", kind: "Recover", targetCell: { x: 3, y: 0 } }],
      }),
      squadConfig: {
        soldiers: [{ archetypeId: "assault" }],
        inventory: {},
      },
    });

    engine.applyCommand({
      type: CommandType.MOVE_TO,
      unitIds: [unit().id],
      target: asWorldPos({ x: 3.5, y: 0.5 }),
    });

    let done = false;
    for (let i = 0; i < 400 && !done; i++) {
      engine.update(100);
      const u = unit();
      const obj = engine.getState().objectives.find((o) => o.id === "disk-1");
      done = u.carriedObjectiveId === "disk-1" || obj?.state === "Completed";
    }
    const u = unit();
    const obj = engine.getState().objectives.find((o) => o.id === "disk-1");
    expect(
      u.carriedObjectiveId === "disk-1" || obj?.state === "Completed",
    ).toBe(true);
  });
});
