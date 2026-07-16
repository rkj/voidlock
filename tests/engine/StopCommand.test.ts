import { describe, it, expect, beforeEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  MapDefinition,
  CommandType,
  UnitState,
  MissionType,
} from "@src/shared/types";
import { asWorldPos } from "@src/shared/types/geometry";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { makeEngine } from "@tests/helpers/EngineFactory";

describe("Stop Command and AI Logic", () => {
  let engine: CoreEngine;
  const mockMap: MapDefinition = makeFloorMap(10, 10, {
    spawnPoints: [{ id: "sp1", pos: { x: 1, y: 1 }, radius: 1 }],
    objectives: [{ id: "obj1", kind: "Recover", targetCell: { x: 5, y: 5 } }],
  });

  beforeEach(() => {
    engine = makeEngine({
      map: mockMap,
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
      missionType: MissionType.Default
    });
  });

  it("should stop and disable AI when STOP command is issued", () => {
    const unit = engine.getState().units[0];

    // 1. Give move command
    engine.applyCommand({
      type: CommandType.MOVE_TO,
      unitIds: [unit.id],
      target: asWorldPos({ x: 5, y: 5 }),
    });

    engine.update(100);
    expect(engine.getState().units[0].state).toBe(UnitState.Moving);
    expect(engine.getState().units[0].aiEnabled).toBe(false);

    // 2. Issue STOP
    engine.applyCommand({
      type: CommandType.STOP,
      unitIds: [unit.id],
    });

    const stateAfterStop = engine.getState();
    expect(stateAfterStop.units[0].state).toBe(UnitState.Idle);
    expect(stateAfterStop.units[0].aiEnabled).toBe(false);

    // 3. Update and ensure it STAYS idle (AI should not take over)
    // Add an objective to trigger AI
    engine.getState().objectives.push({
      id: "obj1",
      kind: "Recover",
      state: "Pending",
      targetCell: { x: 2, y: 2 },
      visible: true,
    });

    // We need to inject the objective into the actual engine state,
    // but getState returns a copy. CoreEngine doesn't have a way to add objectives easily after init
    // except via the constructor or internal logic.
    // Actually, CoreEngine generates them in constructor.
  });

  it("should NOT re-enable AI when a manual MOVE_TO is issued", () => {
    const unit = engine.getState().units[0];

    engine.applyCommand({ type: CommandType.STOP, unitIds: [unit.id] });
    expect(engine.getState().units[0].aiEnabled).toBe(false);

    engine.applyCommand({
      type: CommandType.MOVE_TO,
      unitIds: [unit.id],
      target: asWorldPos({ x: 3, y: 3 }),
    });

    expect(engine.getState().units[0].aiEnabled).toBe(false);
  });

  it("should NOT re-enable AI when SET_ENGAGEMENT is issued", () => {
    const unit = engine.getState().units[0];

    engine.applyCommand({ type: CommandType.STOP, unitIds: [unit.id] });
    expect(engine.getState().units[0].aiEnabled).toBe(false);

    engine.applyCommand({
      type: CommandType.SET_ENGAGEMENT,
      unitIds: [unit.id],
      mode: "ENGAGE",
    });

    expect(engine.getState().units[0].aiEnabled).toBe(false);
  });

  it("should re-enable AI when EXPLORE is issued", () => {
    const unit = engine.getState().units[0];

    engine.applyCommand({ type: CommandType.STOP, unitIds: [unit.id] });
    expect(engine.getState().units[0].aiEnabled).toBe(false);

    engine.applyCommand({
      type: CommandType.EXPLORE,
      unitIds: [unit.id],
    });

    expect(engine.getState().units[0].aiEnabled).toBe(true);
  });
});
