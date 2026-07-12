import { describe, it, expect } from "vitest";
import { RoomDiscoveryManager } from "@src/renderer/controllers/RoomDiscoveryManager";
import { GameState, CellType, MissionType } from "@src/shared/types";

describe("RoomDiscoveryManager (voidlock-4wvob)", () => {
  it("should pick the closest cell to the average room center on an L-shaped room", () => {
    // L-shaped room layout:
    // (0,0) (1,0) (2,0)
    //             (2,1)
    //             (2,2)
    const mockState: GameState = {
      t: 0,
      seed: 123,
      missionType: MissionType.Default,
      map: {
        width: 10,
        height: 10,
        cells: [
          { x: 0, y: 0, type: CellType.Floor, roomId: "room-1" },
          { x: 1, y: 0, type: CellType.Floor, roomId: "room-1" },
          { x: 2, y: 0, type: CellType.Floor, roomId: "room-1" },
          { x: 2, y: 1, type: CellType.Floor, roomId: "room-1" },
          { x: 2, y: 2, type: CellType.Floor, roomId: "room-1" },
        ],
        boundaries: [],
        spawnPoints: [],
      },
      units: [],
      enemies: [],
      visibleCells: [],
      discoveredCells: [],
      objectives: [],
      stats: {} as any,
      status: "Playing",
      settings: {} as any,
      squadInventory: {},
      loot: [],
      mines: [],
      turrets: [],
    };

    const discovery = new RoomDiscoveryManager();
    discovery.update(mockState);

    const center = discovery.getRoomCenter("room-1");
    expect(center).toBeDefined();

    // Average center is (1.4, 0.6)
    // Farthest cells are (0,0) and (2,2) with distance squared = 2.32
    // Nearest cells are (1,0) and (2,1) with distance squared = 0.52
    // If reduce is correct, it must pick one of the nearest cells, NOT one of the farthest.
    expect(center?.x).not.toBe(0);
    // @ts-ignore
    expect(center?.x).not.toBe(2) || expect(center?.y).not.toBe(2);

    // Verify it is one of the nearest cells
    const isNearest = (center?.x === 1 && center?.y === 0) || (center?.x === 2 && center?.y === 1);
    expect(isNearest).toBe(true);
  });
});
