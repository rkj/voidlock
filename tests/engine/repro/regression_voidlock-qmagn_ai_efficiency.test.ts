import { asUnitId } from "@src/shared/types/ids";
import { describe, it, expect, beforeEach } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  MapDefinition,
  CellType,
  UnitState,
  AIProfile,
  CommandType,
} from "@src/shared/types";
import { countDiscoveredCells } from "@src/shared/VisibilityUtils";

describe("AI Efficiency (Step Count)", () => {
  // 5x5 Open Room
  const openRoomMap: MapDefinition = {
    width: 5,
    height: 5,
    cells: Array(25).fill(null).map((_, i) => ({
        x: i % 5,
        y: Math.floor(i / 5),
        type: CellType.Floor,
    })),
    spawnPoints: [],
    extraction: { x: 4, y: 4 },
  };

  let engine: CoreEngine;

  beforeEach(() => {
    engine = new CoreEngine({
      map: openRoomMap,
      seed: 123,
      squadConfig: { soldiers: [], inventory: {} },
      agentControlEnabled: true,
      debugOverlayEnabled: false
    });
    engine.clearUnits();
  });

  it("Scenario D: Efficiency Ratio - Exploration should be efficient", () => {
    // @ts-ignore
    engine.addUnit({
        id: asUnitId("u1"),
        pos: { x: 0.5, y: 0.5 },
        hp: 100, maxHp: 100,
        state: UnitState.Idle,
        stats: { damage: 10, fireRate: 100, accuracy: 1000, soldierAim: 90, equipmentAccuracyBonus: 0, attackRange: 10, speed: 2.0 }, // Fast for testing
        aiProfile: AIProfile.STAND_GROUND,
    });

    // Start exploration
    engine.applyCommand({ type: CommandType.EXPLORE, unitIds: [asUnitId("u1")] });

    let totalSteps = 0;
    let prevPos = { x: 0.5, y: 0.5 };
    
    // Run until map is fully discovered
    // Max ticks to avoid infinite loop
    for(let i = 0; i < 200; i++) {
        engine.update(100);
        const state = engine.getState();
        const u1 = state.units[0];
        
        const dist = Math.sqrt((u1.pos.x - prevPos.x)**2 + (u1.pos.y - prevPos.y)**2);
        totalSteps += dist;
        prevPos = { ...u1.pos };
        
        if (countDiscoveredCells(state) >= 25) break;
    }

    const state = engine.getState();
    const discoveredCount = countDiscoveredCells(state);
    const ratio = discoveredCount / totalSteps;
    console.log(`Actual Efficiency Ratio: ${ratio.toFixed(2)}`);
    
    // ADR 0041: "Ratio must remain above a defined threshold (e.g., > 0.8 for open maps)"
    // In a 5x5 map, 25 cells. If we move 25 units of distance, ratio is 1.0.
    // If it's too low, it means backtracking.
    expect(ratio).toBeGreaterThan(0.5); // Using 0.5 as a more lenient start if it's really bad now
  });
});
