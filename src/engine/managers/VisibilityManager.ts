import type { GameState } from "@src/shared/types";
import { UnitState } from "@src/shared/types";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { DoorManager } from "./DoorManager";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { MapUtils } from "@src/shared/utils/MapUtils";
import { VisibilityUtils } from "@src/shared/utils/VisibilityUtils";

interface UnitVisibilityCache {
  lastX: number;
  lastY: number;
  lastDoorsVersion: number;
  visibleIndices: number[];
}

export class VisibilityManager {
  private unitCache = new Map<string, UnitVisibilityCache>();

  constructor(private los: LineOfSight) {}

  /**
   * Updates the global visibility bitset (gridState) based on the positions of all active units.
   * bit 0: currently visible, bit 1: discovered (persistent fog-of-war).
   */
  public updateVisibility(state: GameState, doorManager?: DoorManager) {
    const width = state.map.width;
    const height = state.map.height;
    const size = width * height;

    if (state.gridState?.length !== size) {
      state.gridState = new Uint8Array(size);
    }
    const gridState = state.gridState;

    // Sync back from discoveredCells if it was manually mutated (for tests)
    // We check length to see if something was added manually
    let bitsetDiscoveredCount = 0;
    for (let i = 0; i < size; i++) {
      if (gridState[i] & 2) bitsetDiscoveredCount++;
    }

    if (
      state.discoveredCells &&
      state.discoveredCells.length > bitsetDiscoveredCount
    ) {
      state.discoveredCells.forEach((key) => {
        const parts = key.split(",");
        const x = parseInt(parts[0]);
        const y = parseInt(parts[1]);
        if (x >= 0 && x < width && y >= 0 && y < height) {
          gridState[y * width + x] |= 2; // bit 1: discovered
        }
      });
    }

    // Reset current visibility (bit 0)
    for (let i = 0; i < size; i++) {
      gridState[i] &= ~1;
    }

    const currentDoorsVersion = doorManager ? doorManager.doorsVersion : -1;

    state.units.forEach((unit) => {
      if (
        unit.hp > 0 &&
        unit.state !== UnitState.Extracted &&
        unit.state !== UnitState.Dead &&
        unit.isDeployed !== false
      ) {
        const cacheKey = unit.id;
        const cached = this.unitCache.get(cacheKey);

        if (
          cached &&
          cached.lastX === unit.pos.x &&
          cached.lastY === unit.pos.y &&
          cached.lastDoorsVersion === currentDoorsVersion
        ) {
          // Cache hit: apply cached visible indices directly without running expensive LOS checks
          const visibleIndices = cached.visibleIndices;
          for (let i = 0; i < visibleIndices.length; i++) {
            gridState[visibleIndices[i]] |= 3; // bit 0: visible, bit 1: discovered
          }
        } else {
          // Cache miss: compute visibility
          const visibleIndices = this.los.updateVisibleCells({
            origin: unit.pos,
            gridState,
            width,
            height,
          });

          this.unitCache.set(cacheKey, {
            lastX: unit.pos.x,
            lastY: unit.pos.y,
            lastDoorsVersion: currentDoorsVersion,
            visibleIndices,
          });
        }
      }
    });

    // Still populate string arrays for now to avoid breaking renderer/tests
    // We can optimize this by only doing it if a flag is set, or just migrating the renderer.
    const visibleArr: string[] = [];
    const discoveredArr: string[] = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const val = state.gridState[y * width + x];
        if (val & 1) visibleArr.push(`${x},${y}`);
        if (val & 2) discoveredArr.push(`${x},${y}`);
      }
    }
    state.visibleCells = visibleArr;
    state.discoveredCells = discoveredArr;
    state.visibleCellsSet = new Set(visibleArr);
    state.discoveredCellsSet = new Set(discoveredArr);
  }

  public revealSpawnArea(state: GameState): void {
    const map = state.map;
    const spawnRoomIds = new Set<string>();
    MapUtils.getSquadSpawns(map).forEach((sp) => {
      const cell = map.cells.find(
        (c) => c.x === Math.floor(sp.x) && c.y === Math.floor(sp.y),
      );
      if (cell?.roomId) spawnRoomIds.add(cell.roomId);
    });

    if (spawnRoomIds.size > 0) {
      map.cells.forEach((cell) => {
        if (cell.roomId && spawnRoomIds.has(cell.roomId)) {
          VisibilityUtils.markCellDiscovered(state, cell.x, cell.y);
        }
      });
    } else {
      // Fallback: just reveal the specific spawn points if no rooms
      MapUtils.getSquadSpawns(map).forEach((sp) => {
        const cell = MathUtils.toCellCoord(sp);
        VisibilityUtils.markCellDiscovered(state, cell.x, cell.y);
      });
    }
  }

  public revealVIPs(state: GameState): void {
    state.units.forEach((u) => {
      if (u.archetypeId === "vip") {
        const cell = MathUtils.toCellCoord(u.pos);
        VisibilityUtils.markCellDiscovered(state, cell.x, cell.y);
      }
    });
  }
}
