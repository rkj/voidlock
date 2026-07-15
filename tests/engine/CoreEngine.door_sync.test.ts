import { describe, it, expect } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  CellType,
  MapDefinition,
  MissionType,
  AIProfile,
  UnitState,
  BoundaryType,
} from "@src/shared/types";

import { asUnitId } from "@src/shared/types/ids";
describe("CoreEngine Door Sync", () => {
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
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
        orientation: "Vertical",
        state: "Closed",
        hp: 100,
        maxHp: 100,
        openDuration: 0.5, // 500ms
      },
    ],
    spawnPoints: [],
    objectives: [],
  };

  it("should update Graph boundary type when door opens", () => {
    const engine = new CoreEngine({
      map: mockMap,
      seed: 123,
      squadConfig: { soldiers: [], inventory: {} },
      agentControlEnabled: false,
      debugOverlayEnabled: false,
      missionType: MissionType.Default
    });
    const grid = (engine as any).gameGrid;
    const graph = grid.getGraph();
    const boundary = graph.getBoundary(0, 0, 1, 0);

    expect(boundary).toBeDefined();
    expect(boundary?.type).toBe(BoundaryType.Door); // Initially closed

    // Trigger door open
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
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
    });

    // Run update to trigger "Opening" logic (timer start)
    engine.update(16);
    let door = (engine as any).doors.get("door1");
    expect(door.targetState).toBe("Open");
    expect(door.openTimer).toBe(500);

    // Run update to complete timer (32 * 16 = 512ms)
    engine.update(512);
    door = (engine as any).doors.get("door1");
    expect(door.state).toBe("Open");

    // CHECK: Boundary should now be Open
    expect(boundary?.type).toBe(BoundaryType.Open);
  });

  it("should update Graph boundary type when door closes", () => {
    // Setup with OPEN door
    const mapWithOpenDoor = JSON.parse(JSON.stringify(mockMap));
    mapWithOpenDoor.doors[0].state = "Open";

    const engine = new CoreEngine({
      map: mapWithOpenDoor,
      seed: 123,
      squadConfig: { soldiers: [], inventory: {} },
      agentControlEnabled: false,
      debugOverlayEnabled: false,
      missionType: MissionType.Default
    });
    const grid = (engine as any).gameGrid;
    const graph = grid.getGraph();
    const boundary = graph.getBoundary(0, 0, 1, 0);

    // Add a unit far away to keep game in 'Playing' state (otherwise empty squad = Lost)
    // @ts-ignore
    engine.addUnit({
      id: asUnitId("u_anchor"),
      pos: { x: 2.5, y: 0.5 }, // Far from door (boundary 0,0-1,0)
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
      damageDealt: 0, objectivesCompleted: 0, positionHistory: [],
    });

    // Initial state check: Boundary should be OPEN
    expect(boundary?.type).toBe(BoundaryType.Open);

    // Update to trigger Close logic (starts timer)
    engine.update(16);
    let door = (engine as any).doors.get("door1");
    expect(door.targetState).toBe("Closed");
    expect(door.openTimer).toBe(500);

    // Update to complete timer (32 * 16 = 512ms)
    engine.update(512);
    door = (engine as any).doors.get("door1");
    expect(door.state).toBe("Closed");

    expect(boundary?.type).toBe(BoundaryType.Door);
  });
});
