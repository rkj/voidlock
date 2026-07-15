import { asUnitId } from "@src/shared/types/ids";
import { describe, it, expect, vi } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { LineOfSight } from "@src/engine/LineOfSight";
import {
  CellType,
  MapDefinition,
  MissionType,
  AIProfile,
  UnitState,
} from "@src/shared/types";

describe("Visibility Caching (voidlock-z257x)", () => {
  const mockMap: MapDefinition = {
    width: 3,
    height: 1,
    cells: [
      { x: 0, y: 0, type: CellType.Floor },
      { x: 1, y: 0, type: CellType.Floor },
      { x: 2, y: 0, type: CellType.Floor },
    ],
    doors: [
      {
        id: "door1",
        segment: [
          { x: 1, y: 0 },
          { x: 2, y: 0 },
        ],
        orientation: "Vertical",
        state: "Closed",
        hp: 100,
        maxHp: 100,
        openDuration: 0.5,
      },
    ],
    spawnPoints: [],
    objectives: [],
  };

  it("should cache visibility and invalidate on movement or door state change", () => {
    const spy = vi.spyOn(LineOfSight.prototype, "updateVisibleCells");

    // Initialize engine
    const engine = new CoreEngine({
      map: mockMap,
      seed: 123,
      squadConfig: { soldiers: [], inventory: {} },
      agentControlEnabled: false,
      debugOverlayEnabled: false,
      missionType: MissionType.Default,
      skipDeployment: true,
    });

    // Add a unit
    // @ts-ignore
    engine.addUnit({
      id: asUnitId("u1"),
      pos: { x: 0.5, y: 0.5 },
      hp: 10,
      maxHp: 10,
      state: UnitState.Idle,
      stats: {
        damage: 1,
        fireRate: 500,
        accuracy: 1000,
        soldierAim: 90,
        equipmentAccuracyBonus: 0,
        attackRange: 1,
        speed: 20,
      },
      aiProfile: AIProfile.STAND_GROUND,
      aiEnabled: true,
      commandQueue: [],
      archetypeId: "assault",
      kills: 0,
      damageDealt: 0,
      objectivesCompleted: 0,
      positionHistory: [],
    });

    // Clear initial constructor-triggered spy calls
    spy.mockClear();

    // 1. First update: cache miss (unit pos not cached yet)
    (engine as any).visibilityManager.updateVisibility(engine.getState(), (engine as any).doorManager);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockClear();

    // 2. Second update: cache hit (no change to unit pos or door state)
    (engine as any).visibilityManager.updateVisibility(engine.getState(), (engine as any).doorManager);
    expect(spy).toHaveBeenCalledTimes(0);
    spy.mockClear();

    // 3. Move the unit: cache miss
    const state = engine.getState();
    state.units[0].pos = { x: 1.5, y: 0.5 };
    (engine as any).visibilityManager.updateVisibility(state, (engine as any).doorManager);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockClear();

    // 4. Update with same pos: cache hit
    (engine as any).visibilityManager.updateVisibility(engine.getState(), (engine as any).doorManager);
    expect(spy).toHaveBeenCalledTimes(0);
    spy.mockClear();

    // 5. Change door state: cache miss
    // Simulate door state change by updating door state and version
    const door = (engine as any).doorManager.getDoors().get("door1");
    if (door) {
      door.state = "Open";
      (engine as any).doorManager.updateDoorBoundary(door);
    }
    (engine as any).visibilityManager.updateVisibility(engine.getState(), (engine as any).doorManager);
    expect(spy).toHaveBeenCalledTimes(1);

    spy.mockRestore();
  });
});
