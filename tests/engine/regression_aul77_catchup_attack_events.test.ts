import { describe, it, expect, vi } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { UnitManager } from "@src/engine/managers/UnitManager";
import {
  CellType,
  MapDefinition,
  MissionType,
  EngineMode,
} from "@src/shared/types";

describe("Catchup Attack Events Regression (voidlock-aul77)", () => {
  const mockMap: MapDefinition = {
    width: 2,
    height: 2,
    cells: [
      { x: 0, y: 0, type: CellType.Floor },
      { x: 1, y: 0, type: CellType.Floor },
      { x: 0, y: 1, type: CellType.Floor },
      { x: 1, y: 1, type: CellType.Floor },
    ],
    walls: [],
    spawnPoints: [],
    objectives: [],
  };

  it("should not accumulate attack events across ticks during runCatchup", () => {
    // Spy on UnitManager.prototype.update and push a dummy attack event on every simulation tick
    const spy = vi.spyOn(UnitManager.prototype, "update").mockImplementation(function(params: any) {
      params.state.attackEvents = params.state.attackEvents || [];
      params.state.attackEvents.push({
        type: "SHOOT",
        unitId: "u1",
        targetId: "e1",
      } as any);
    });

    // Run catchup for 5 ticks (80ms total, 16ms per tick)
    const engine = new CoreEngine({
      map: mockMap,
      seed: 123,
      squadConfig: { soldiers: [], inventory: {} },
      agentControlEnabled: false,
      debugOverlayEnabled: false,
      missionType: MissionType.Default,
      mode: EngineMode.Simulation,
      targetTick: 80,
      skipDeployment: true,
    });

    const state = engine.getState();
    
    // Check that spy was called 5 times (meaning 5 simulation ticks ran)
    expect(spy).toHaveBeenCalledTimes(5);

    // Verify that attackEvents has exactly 1 event (from the last tick) instead of 5 accumulated events
    expect(state.attackEvents).toBeDefined();
    expect(state.attackEvents?.length).toBe(1);

    spy.mockRestore();
  });
});
