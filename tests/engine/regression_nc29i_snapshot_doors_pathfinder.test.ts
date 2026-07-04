import { describe, it, expect } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import {
  CellType,
  MapDefinition,
  MissionType,
  EngineMode,
} from "@src/shared/types";

describe("Snapshot Hydration Doors Regression (voidlock-nc29i)", () => {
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
        openDuration: 0.5,
      },
    ],
    spawnPoints: [],
    objectives: [],
  };

  it("should update Pathfinder and LineOfSight door map after snapshot hydration", () => {
    // 1. Create original engine and run it
    const originalEngine = new CoreEngine({
      map: mockMap,
      seed: 123,
      squadConfig: { soldiers: [], inventory: {} },
      agentControlEnabled: false,
      debugOverlayEnabled: false,
      missionType: MissionType.Default,
      debugSnapshots: true,
      debugSnapshotInterval: 16,
      skipDeployment: true,
    });

    // Verify initial pathfinding with allowClosedDoors = false fails because door is closed
    const pathBefore = (originalEngine as any).pathfinder.findPath(
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      false
    );
    expect(pathBefore).toBeNull();

    // Verify initial line of sight is blocked by closed door
    const losBefore = (originalEngine as any).los.computeVisibleCells({ x: 0.5, y: 0.5 });
    expect(losBefore).not.toContain("2,0");

    // Trigger simulation tick to record snapshot
    originalEngine.update(16);

    // Get snapshot
    const stateWithSnapshots = originalEngine.getState(false, true);
    expect(stateWithSnapshots.snapshots).toBeDefined();
    const snapshot = stateWithSnapshots.snapshots[0];
    expect(snapshot).toBeDefined();

    // Modify the door state in the snapshot to be Open without JSON serialization
    const updatedSnapshot = {
      ...snapshot,
      map: {
        ...snapshot.map,
        doors: [
          {
            ...snapshot.map.doors[0],
            state: "Open" as const,
          },
        ],
      },
    };

    // 2. Create new engine and hydrate it with the updated snapshot
    const hydratedEngine = new CoreEngine({
      map: mockMap,
      seed: 123,
      squadConfig: { soldiers: [], inventory: {} },
      agentControlEnabled: false,
      debugOverlayEnabled: false,
      missionType: MissionType.Default,
      mode: EngineMode.Replay,
      targetTick: 16,
      initialSnapshots: [updatedSnapshot],
    });

    // Check that pathfinder on the hydrated engine now finds a path
    const pathAfter = (hydratedEngine as any).pathfinder.findPath(
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      false
    );
    expect(pathAfter).not.toBeNull();
    expect(pathAfter).toEqual([{ x: 1, y: 0 }, { x: 2, y: 0 }]);

    // Check that line of sight on the hydrated engine now has visibility through the open door
    const losAfter = (hydratedEngine as any).los.computeVisibleCells({ x: 0.5, y: 0.5 });
    expect(losAfter).toContain("2,0");
  });
});
