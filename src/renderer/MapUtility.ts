import type { MapDefinition, Door, Vector2, Cell } from "@src/shared/types";

interface LegacyCell extends Cell {
  doorId?: string;
}

interface LegacyMapData extends Omit<MapDefinition, "cells"> {
  cells: LegacyCell[];
}

/** The schema drops the old per-cell door ids, so they are read from the file. */
function legacyDoorIds(file: unknown): Map<string, string> {
  const ids = new Map<string, string>();
  const cells: unknown =
    typeof file === "object" && file !== null ? Reflect.get(file, "cells") : null;
  if (!Array.isArray(cells)) return ids;
  for (const cell of cells as unknown[]) {
    if (typeof cell !== "object" || cell === null) continue;
    const doorId: unknown = Reflect.get(cell, "doorId");
    if (typeof doorId === "string") {
      ids.set(`${String(Reflect.get(cell, "x"))},${String(Reflect.get(cell, "y"))}`, doorId);
    }
  }
  return ids;
}

export class MapUtility {
  /** A validated static map, with the doors of the file it was read from. */
  public static importStaticMap(file: unknown, map: MapDefinition): MapDefinition {
    const doorIds = legacyDoorIds(file);
    return MapUtility.transformMapData({
      ...map,
      cells: map.cells.map((cell) => ({
        ...cell,
        doorId: doorIds.get(`${cell.x},${cell.y}`),
      })),
    });
  }

  public static transformMapData(oldMapData: LegacyMapData): MapDefinition {
    const newCells = oldMapData.cells.map((cell: LegacyCell) => {
      const { doorId: _doorId, ...rest } = cell;
      return rest;
    });

    const doors: Door[] = [];
    const doorIdMap = new Map<
      string,
      { segment: Vector2[]; orientation: "Horizontal" | "Vertical" }
    >();

    oldMapData.cells.forEach((cell: LegacyCell) => {
      if (cell.doorId) {
        const { x, y, doorId } = cell;
        if (!doorIdMap.has(doorId)) {
          doorIdMap.set(doorId, { segment: [], orientation: "Vertical" });
        }
        doorIdMap.get(doorId)?.segment.push({ x, y });
      }
    });

    doorIdMap.forEach((doorProps, id) => {
      const uniqueX = new Set(doorProps.segment.map((v) => v.x)).size;
      const uniqueY = new Set(doorProps.segment.map((v) => v.y)).size;

      if (uniqueX === 1 && doorProps.segment.length > 1) {
        doorProps.orientation = "Vertical";
        doorProps.segment.sort((a, b) => a.y - b.y);
      } else if (uniqueY === 1 && doorProps.segment.length > 1) {
        doorProps.orientation = "Horizontal";
        doorProps.segment.sort((a, b) => a.x - b.x);
      } else {
        doorProps.orientation = "Vertical";
      }

      doors.push({
        id,
        segment: doorProps.segment,
        orientation: doorProps.orientation,
        state: "Closed",
        hp: 100,
        maxHp: 100,
        openDuration: 1,
      });
    });

    return {
      ...oldMapData,
      cells: newCells,
      // Doors the map declares win over ones rebuilt from old cell ids.
      doors: oldMapData.doors?.length ? oldMapData.doors : doors,
    };
  }
}
