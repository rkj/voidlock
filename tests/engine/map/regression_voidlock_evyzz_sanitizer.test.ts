import { describe, it, expect } from "vitest";
import { MapSanitizer } from "@src/engine/map/MapSanitizer";
import { MapFactory } from "@src/engine/map/MapFactory";
import {
  MapDefinition,
  CellType,
  MapGeneratorType,
} from "@src/shared/types";

describe("Regression voidlock-evyzz: MapSanitizer reachability and feature cleanup", () => {
  it("should preserve cells reachable from squadSpawn even when there are no enemy spawnPoints", () => {
    const map: MapDefinition = {
      width: 5,
      height: 5,
      cells: Array(25)
        .fill(null)
        .map((_, i) => ({
          x: i % 5,
          y: Math.floor(i / 5),
          type: CellType.Floor,
        })),
      spawnPoints: [], // No enemy spawn points
      squadSpawn: { x: 2.5, y: 2.5 },
      extraction: { x: 4, y: 4 },
      objectives: [
        { id: "obj-1", kind: "Recover", targetCell: { x: 0, y: 0 } },
      ],
    };

    MapSanitizer.sanitize(map);

    // Because squadSpawn is at (2,2), reachability seeds from it and preserves all connected cells
    expect(map.cells.length).toBe(25);
    expect(map.squadSpawn).toBeDefined();
    expect(map.extraction).toBeDefined();
    expect(map.objectives?.length).toBe(1);
  });

  it("should null out or filter features that land in unreachable/removed cells", () => {
    // A corridor of Floor cells from (0,0) to (2,0)
    // And isolated Floor cells at (4,4) where extraction & objectives are
    const map: MapDefinition = {
      width: 5,
      height: 5,
      cells: [
        { x: 0, y: 0, type: CellType.Floor },
        { x: 1, y: 0, type: CellType.Floor },
        { x: 2, y: 0, type: CellType.Floor },
        // Isolated cell
        { x: 4, y: 4, type: CellType.Floor },
      ],
      squadSpawn: { x: 0.5, y: 0.5 },
      extraction: { x: 4.5, y: 4.5 }, // Isolated
      objectives: [
        { id: "obj-1", kind: "Recover", targetCell: { x: 4, y: 4 } }, // Isolated
      ],
    };

    MapSanitizer.sanitize(map);

    // Reachability only preserves (0,0), (1,0), (2,0) because squadSpawn is there.
    // (4,4) is unreachable and removed.
    const hasCell = (x: number, y: number) => map.cells.some(c => c.x === x && c.y === y);
    expect(hasCell(0, 0)).toBe(true);
    expect(hasCell(4, 4)).toBe(false);

    // Extraction and objectives in unreachable cells should be cleared/removed
    expect(map.extraction).toBeUndefined();
    expect(map.objectives).toEqual([]);
  });

  it("should throw an error in MapFactory if generated map is invalid", () => {
    expect(() => {
      MapFactory.generate({
        seed: 42,
        width: 1, // Invalid: width too small (min 6)
        height: 1, // Invalid: height too small (min 6)
        type: MapGeneratorType.Procedural,
      });
    }).toThrowError(/Generated map has validation issues/);
  });
});
