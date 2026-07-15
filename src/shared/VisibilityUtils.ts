import type { GameState } from "./types";

/**
 * gridState is the single authoritative visibility encoding (voidlock-sg9bx):
 * one byte per cell, indexed `y * map.width + x`.
 *
 * The engine writes it every tick (VisibilityManager); everything else reads
 * through the helpers below. String-key collections are derived on demand and
 * never stored on GameState.
 */
export const VISIBLE_BIT = 1;
export const DISCOVERED_BIT = 2;

/** Fields old replays/snapshots may carry instead of (or alongside) gridState. */
export interface LegacyVisibilitySnapshot {
  gridState?: Uint8Array | number[] | Record<string, number>;
  visibleCells?: string[];
  discoveredCells?: string[];
}

export function ensureGridState(state: GameState): Uint8Array {
  const size = state.map.width * state.map.height;
  if (state.gridState?.length !== size) {
    state.gridState = new Uint8Array(size);
  }
  return state.gridState;
}

function inBounds(state: GameState, x: number, y: number): boolean {
  return x >= 0 && x < state.map.width && y >= 0 && y < state.map.height;
}

export function isCellVisible(state: GameState, x: number, y: number): boolean {
  if (!inBounds(state, x, y) || !state.gridState) return false;
  return (state.gridState[y * state.map.width + x] & VISIBLE_BIT) !== 0;
}

export function isCellDiscovered(
  state: GameState,
  x: number,
  y: number,
): boolean {
  if (!inBounds(state, x, y) || !state.gridState) return false;
  return (state.gridState[y * state.map.width + x] & DISCOVERED_BIT) !== 0;
}

/** Marks a cell currently visible (implies discovered). */
export function markCellVisible(state: GameState, x: number, y: number): void {
  if (!inBounds(state, x, y)) return;
  ensureGridState(state)[y * state.map.width + x] |=
    VISIBLE_BIT | DISCOVERED_BIT;
}

export function markCellDiscovered(
  state: GameState,
  x: number,
  y: number,
): void {
  if (!inBounds(state, x, y)) return;
  ensureGridState(state)[y * state.map.width + x] |= DISCOVERED_BIT;
}

function getCellKeys(state: GameState, bit: number): string[] {
  const keys: string[] = [];
  const grid = state.gridState;
  if (!grid) return keys;
  const width = state.map.width;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] & bit) keys.push(`${i % width},${Math.floor(i / width)}`);
  }
  return keys;
}

/** Derives "x,y" keys of currently visible cells. Allocates: don't call per-cell. */
export function getVisibleCellKeys(state: GameState): string[] {
  return getCellKeys(state, VISIBLE_BIT);
}

/** Derives "x,y" keys of discovered cells. Allocates: don't call per-cell. */
export function getDiscoveredCellKeys(state: GameState): string[] {
  return getCellKeys(state, DISCOVERED_BIT);
}

export function countDiscoveredCells(state: GameState): number {
  const grid = state.gridState;
  if (!grid) return 0;
  let count = 0;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] & DISCOVERED_BIT) count++;
  }
  return count;
}

/**
 * Rebuilds a Uint8Array gridState from a snapshot that may have been
 * JSON round-tripped (Uint8Array becomes a plain index->value object) or may
 * predate gridState entirely (legacy visibleCells/discoveredCells arrays).
 */
export function rehydrateGridState(
  raw: LegacyVisibilitySnapshot,
  width: number,
  height: number,
): Uint8Array {
  const size = width * height;
  const g = raw.gridState;

  if (g instanceof Uint8Array && g.length === size) {
    return new Uint8Array(g);
  }
  if (Array.isArray(g) && g.length === size) {
    return Uint8Array.from(g);
  }
  if (g && typeof g === "object" && !Array.isArray(g) && !(g instanceof Uint8Array)) {
    const entries = Object.entries(g);
    if (entries.length > 0) {
      const arr = new Uint8Array(size);
      for (const [k, v] of entries) {
        const i = Number(k);
        if (Number.isInteger(i) && i >= 0 && i < size) {
          arr[i] = Number(v) & 0xff;
        }
      }
      return arr;
    }
  }

  // Legacy replays/snapshots: rebuild from the old string arrays.
  const arr = new Uint8Array(size);
  const put = (key: string, bits: number) => {
    const [x, y] = key.split(",").map(Number);
    if (x >= 0 && x < width && y >= 0 && y < height) {
      arr[y * width + x] |= bits;
    }
  };
  raw.discoveredCells?.forEach((k) => put(k, DISCOVERED_BIT));
  raw.visibleCells?.forEach((k) => put(k, VISIBLE_BIT | DISCOVERED_BIT));
  return arr;
}
