import type { MapDefinition } from "@src/shared/types";
import { CellType } from "@src/shared/types";

/**
 * An all-floor rectangular map with a spawn point at (1,1) and extraction at
 * the far corner. Pass overrides to adjust spawnPoints/extraction/etc.
 */
export function makeFloorMap(
  width = 10,
  height = 10,
  overrides: Partial<MapDefinition> = {},
): MapDefinition {
  return {
    width,
    height,
    cells: Array(width * height)
      .fill(null)
      .map((_, i) => ({
        x: i % width,
        y: Math.floor(i / width),
        type: CellType.Floor,
      })),
    spawnPoints: [{ id: "s1", pos: { x: 1, y: 1 }, radius: 1 }],
    extraction: { x: width - 1, y: height - 1 },
    ...overrides,
  };
}

/**
 * A 1-cell-tall corridor of the given length with extraction at the far end.
 */
export function makeCorridorMap(
  length = 10,
  overrides: Partial<MapDefinition> = {},
): MapDefinition {
  return {
    width: length,
    height: 1,
    cells: Array(length)
      .fill(null)
      .map((_, i) => ({
        x: i,
        y: 0,
        type: CellType.Floor,
      })),
    spawnPoints: [],
    extraction: { x: length - 1, y: 0 },
    ...overrides,
  };
}
