import { describe, it, expect } from "vitest";
import { MapFactory as MapGenerator } from "@src/engine/map/MapFactory";
import {
  TileAssembly,
  CellType,
  BoundaryType,
  MapGeneratorType,
} from "@src/shared/types";
import { SpaceHulkTileLibrary as SpaceHulkTiles } from "@src/content/spaceHulkTiles";
import { Graph } from "@src/engine/Graph";

describe("MapGenerator.assemble", () => {
  it("should assemble a single 1x1 corridor tile", () => {
    const assembly: TileAssembly = {
      tiles: [{ tileId: "corridor_1x1", x: 0, y: 0, rotation: 0 }],
    };

    const map = MapGenerator.assemble(assembly, SpaceHulkTiles);
    const graph = new Graph(map);

    expect(map.width).toBe(1);
    expect(map.height).toBe(1);
    expect(map.cells[0].type).toBe(CellType.Floor);

    // 1x1 Corridor has Open North/South, Closed East/West
    const cell = graph.cells[0][0];
    expect(cell.edges.n?.type).toBe(BoundaryType.Wall); // Border is wall
    expect(cell.edges.s?.type).toBe(BoundaryType.Wall); // Border is wall
    // Wait, SpaceHulkTiles might have different definitions.
    // Let's check what's actually expected.
  });

  it("should assemble two connecting tiles", () => {
    const assembly: TileAssembly = {
      tiles: [
        { tileId: "corridor_1x1", x: 0, y: 0, rotation: 0 },
        { tileId: "corridor_1x1", x: 0, y: 1, rotation: 0 },
      ],
    };

    const map = MapGenerator.assemble(assembly, SpaceHulkTiles);
    const graph = new Graph(map);

    expect(map.width).toBe(1);
    expect(map.height).toBe(2);

    const boundary = graph.getBoundary(0, 0, 0, 1);
    // Should be open if tiles connect
    expect(boundary?.type).toBe(BoundaryType.Open);
  });

  it("should assemble a larger room and handle internal walls", () => {
    const assembly: TileAssembly = {
      tiles: [{ tileId: "room_3x3", x: 0, y: 0, rotation: 0 }],
    };

    const map = MapGenerator.assemble(assembly, SpaceHulkTiles);
    const graph = new Graph(map);
    expect(map.width).toBe(3);
    expect(map.height).toBe(3);

    // Center cell (1,1) should have all internal edges open
    const cell = graph.cells[1][1];
    expect(cell.edges.n?.type).toBe(BoundaryType.Open);
    expect(cell.edges.e?.type).toBe(BoundaryType.Open);
    expect(cell.edges.s?.type).toBe(BoundaryType.Open);
    expect(cell.edges.w?.type).toBe(BoundaryType.Open);
  });

  it("should normalize coordinates (handle negative placement)", () => {
    const assembly: TileAssembly = {
      tiles: [{ tileId: "corridor_1x1", x: -5, y: -5, rotation: 0 }],
    };
    const map = MapGenerator.assemble(assembly, SpaceHulkTiles);
    expect(map.width).toBe(1);
    expect(map.height).toBe(1);
    expect(map.cells[0].x).toBe(0);
    expect(map.cells[0].y).toBe(0);
  });

  it("should assemble a valid playable map", () => {
    const assembly: TileAssembly = {
      tiles: [
        { tileId: "room_3x3", x: 0, y: 0, rotation: 0 },
        { tileId: "room_3x3", x: 3, y: 0, rotation: 0 },
        { tileId: "room_3x3", x: 6, y: 0, rotation: 0 },
        { tileId: "room_3x3", x: 9, y: 0, rotation: 0 },
      ],
      globalSpawnPoints: [{ id: "sp1", cell: { x: 4, y: 1 } }],
      globalSquadSpawn: { cell: { x: 1, y: 1 } },
      globalExtraction: { cell: { x: 7, y: 1 } },
      globalObjectives: [
        { id: "obj1", kind: "Recover", cell: { x: 10, y: 1 } },
      ],
    };

    const map = MapGenerator.assemble(assembly, SpaceHulkTiles);
    const generator = new MapGenerator({
      seed: 123,
      width: map.width,
      height: map.height,
      type: MapGeneratorType.Procedural,
    });
    const result = generator.validate(map);

    expect(
      result.isValid,
      `Validation Issues: ${result.issues.join(", ")}`,
    ).toBe(true);
  });
});
