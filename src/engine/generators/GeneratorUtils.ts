import type { Cell, ObjectiveDefinition, SpawnPoint, Vector2 } from "@src/shared/types";
import { CellType } from "@src/shared/types";
import type { PRNG } from "@src/shared/PRNG";
import { PlacementValidator, OccupantType } from "./PlacementValidator";
import { MathUtils } from "@src/shared/utils/MathUtils";

export class GeneratorUtils {
  /**
   * Attempts to place objectives in available rooms.
   * Prioritizes unoccupied rooms, then falls back to any unoccupied floor cell.
   */
  public static placeObjectives(params: {
    prng: PRNG;
    placementValidator: PlacementValidator;
    objectives: ObjectiveDefinition[];
    roomsMap: Map<string, Cell[]>;
    floors: Cell[];
    count?: number;
    kind?: "Recover" | "Kill" | "Escort";
  }): void {
    const {
      prng,
      placementValidator,
      objectives,
      roomsMap,
      floors,
      count = 1,
      kind = "Recover",
    } = params;

    const remainingRoomIds = Array.from(roomsMap.keys()).filter(
      (rid) => !placementValidator.isRoomOccupied(rid),
    );
    prng.shuffle(remainingRoomIds);

    let placed = 0;
    for (let i = 0; i < remainingRoomIds.length && placed < count; i++) {
      const rid = remainingRoomIds[i];
      const cells = roomsMap.get(rid);
      if (!cells || cells.length === 0) continue;

      const c = cells[prng.nextInt(0, cells.length - 1)];
      let objDef: ObjectiveDefinition;
      if (kind === "Recover") {
        objDef = {
          id: `obj-${objectives.length + 1}`,
          kind: "Recover",
          targetCell: { x: c.x, y: c.y },
        };
      } else if (kind === "Kill") {
        objDef = {
          id: `obj-${objectives.length + 1}`,
          kind: "Kill",
          targetEnemyId: "",
          targetCell: { x: c.x, y: c.y },
        };
      } else {
        objDef = {
          id: `obj-${objectives.length + 1}`,
          kind: "Escort",
          targetCell: { x: c.x, y: c.y },
        };
      }
      objectives.push(objDef);
      placementValidator.occupy(c, OccupantType.Objective, rid);
      placed++;
    }

    // Fallback: place in any available floor if rooms are exhausted
    if (placed < count) {
      const available = floors.filter((c) => !placementValidator.isCellOccupied(c));
      prng.shuffle(available);
      for (const c of available) {
        if (placed >= count) break;
        const rid = `room-forced-obj-${c.x}-${c.y}`;
        c.roomId = rid;
        let objDef: ObjectiveDefinition;
        if (kind === "Recover") {
          objDef = {
            id: `obj-${objectives.length + 1}`,
            kind: "Recover",
            targetCell: { x: c.x, y: c.y },
          };
        } else if (kind === "Kill") {
          objDef = {
            id: `obj-${objectives.length + 1}`,
            kind: "Kill",
            targetEnemyId: "",
            targetCell: { x: c.x, y: c.y },
          };
        } else {
          objDef = {
            id: `obj-${objectives.length + 1}`,
            kind: "Escort",
            targetCell: { x: c.x, y: c.y },
          };
        }
        objectives.push(objDef);
        placementValidator.occupy(c, OccupantType.Objective, rid);
        placed++;
      }
    }
  }

  /**
   * Attempts to place enemy spawn points in available rooms.
   */
  public static placeEnemies(params: {
    prng: PRNG;
    placementValidator: PlacementValidator;
    spawnPoints: SpawnPoint[];
    roomsMap: Map<string, Cell[]>;
    floors: Cell[];
    count: number;
  }): void {
    const { prng, placementValidator, spawnPoints, roomsMap, floors, count } = params;

    const roomIds = Array.from(roomsMap.keys());
    prng.shuffle(roomIds);

    let placed = 0;
    for (let i = 0; i < roomIds.length && placed < count; i++) {
      const rid = roomIds[i];
      if (placementValidator.isRoomOccupied(rid)) continue;

      const cells = roomsMap.get(rid);
      if (!cells || cells.length === 0) continue;

      const available = cells.filter((c) => !placementValidator.isCellOccupied(c));
      if (available.length === 0) continue;

      const c = available[prng.nextInt(0, available.length - 1)];
      spawnPoints.push({
        id: `sp-enemy-${spawnPoints.length + 1}`,
        pos: { x: c.x, y: c.y },
        radius: 1,
      });
      placementValidator.occupy(c, OccupantType.EnemySpawn, rid);
      placed++;
    }

    // Fallback: place in any available floor
    if (placed < count) {
      const available = floors.filter((c) => !placementValidator.isCellOccupied(c));
      prng.shuffle(available);
      for (const c of available) {
        if (placed >= count) break;
        const rid = `room-forced-enemy-${placed}-${c.x}-${c.y}`;
        c.roomId = rid;
        spawnPoints.push({
          id: `sp-enemy-${spawnPoints.length + 1}`,
          pos: { x: c.x, y: c.y },
          radius: 1,
        });
        placementValidator.occupy(c, OccupantType.EnemySpawn, rid);
        placed++;
      }
    }

    // Critical Fallback: if STILL nothing placed, force one anywhere
    if (placed === 0 && count > 0) {
      // Find a cell to place the enemy spawn. We must never stack on SquadSpawn if possible, and prefer the least harmful occupant.
      const candidates = floors.filter(
        (c) => placementValidator.getOccupantType(c) !== OccupantType.SquadSpawn
      );
      const targetList = candidates.length > 0 ? candidates : floors;

      // Prefer Loot, then EnemySpawn, then Objective/Extraction, then anything else
      let chosen = targetList.find(
        (c) => placementValidator.getOccupantType(c) === OccupantType.Loot
      );
      if (!chosen) {
        chosen = targetList.find(
          (c) => placementValidator.getOccupantType(c) === OccupantType.EnemySpawn
        );
      }
      if (!chosen) {
        chosen = targetList.find(
          (c) =>
            placementValidator.getOccupantType(c) === OccupantType.Objective ||
            placementValidator.getOccupantType(c) === OccupantType.Extraction
        );
      }
      if (!chosen) {
        chosen = targetList[0];
      }

      const rid = `room-forced-enemy-fallback-${chosen.x}-${chosen.y}`;
      chosen.roomId = rid;
      spawnPoints.push({
        id: `sp-enemy-fallback`,
        pos: { x: chosen.x, y: chosen.y },
        radius: 1,
      });
      placementValidator.occupy(chosen, OccupantType.EnemySpawn, rid, false);
    }
  }

  public static getRoomsInCells(cells: Cell[], excludeCorridors: boolean = false): Map<string, Cell[]> {
    const roomsMap = new Map<string, Cell[]>();
    cells.forEach((c) => {
      if (c.type === CellType.Floor && c.roomId) {
        if (excludeCorridors && c.roomId.startsWith("corridor-")) return;
        let roomCells = roomsMap.get(c.roomId);
        if (!roomCells) {
          roomCells = [];
          roomsMap.set(c.roomId, roomCells);
        }
        roomCells.push(c);
      }
    });
    return roomsMap;
  }

  public static placeSquadSpawns(params: {
    prng: PRNG;
    placementValidator: PlacementValidator;
    squadQuad: Cell[];
    excludeCorridors?: boolean;
  }): { squadSpawn: Vector2; squadSpawns: Vector2[] } {
    const { prng, placementValidator, squadQuad, excludeCorridors = false } = params;
    const roomsInSquadQuadMap = GeneratorUtils.getRoomsInCells(squadQuad, excludeCorridors);
    const squadRoomIds = Array.from(roomsInSquadQuadMap.keys());
    prng.shuffle(squadRoomIds);
    const maxSquadSpawns = 2;
    const squadSpawns: Vector2[] = [];
    let squadSpawn: Vector2 | undefined;

    for (let i = 0; i < Math.min(maxSquadSpawns, squadRoomIds.length); i++) {
      const cells = roomsInSquadQuadMap.get(squadRoomIds[i]);
      if (!cells || cells.length === 0) continue;
      const c = cells[0];
      if (i === 0) squadSpawn = c;
      squadSpawns.push({ x: c.x, y: c.y });
      placementValidator.occupy(c, OccupantType.SquadSpawn, c.roomId);
    }

    if (squadSpawns.length < maxSquadSpawns) {
      const available = squadQuad.filter((c) => !placementValidator.isCellOccupied(c));
      prng.shuffle(available);
      while (squadSpawns.length < maxSquadSpawns && available.length > 0) {
        const c = available.pop();
        if (!c) break;
        const rid = `room-forced-squad-${squadSpawns.length}-${c.x}-${c.y}`;
        c.roomId = rid;
        if (squadSpawns.length === 0) squadSpawn = { x: c.x, y: c.y };
        squadSpawns.push({ x: c.x, y: c.y });
        placementValidator.occupy(c, OccupantType.SquadSpawn, rid);
      }
    }

    return {
      squadSpawn: squadSpawn || { x: 0, y: 0 },
      squadSpawns,
    };
  }

  public static findExtQuadIdx(params: {
    squadQuadIdx: number;
    quadrants: Cell[][];
    nonEmptyQuads: { q: Cell[]; i: number }[];
  }): number {
    const { squadQuadIdx, quadrants, nonEmptyQuads } = params;
    const oppositeMap: Record<number, number> = { 0: 3, 3: 0, 1: 2, 2: 1 };
    let extQuadIdx = oppositeMap[squadQuadIdx];
    if (quadrants[extQuadIdx].length > 0) return extQuadIdx;

    let maxDist = -1;
    nonEmptyQuads.forEach((o) => {
      const p1 = { x: o.i % 2, y: Math.floor(o.i / 2) };
      const p2 = { x: squadQuadIdx % 2, y: Math.floor(squadQuadIdx / 2) };
      const dist = MathUtils.getManhattanDistance(p1, p2);
      if (dist > maxDist) {
        maxDist = dist;
        extQuadIdx = o.i;
      }
    });
    return extQuadIdx;
  }

  public static placeExtraction(params: {
    prng: PRNG;
    placementValidator: PlacementValidator;
    extQuad: Cell[];
    excludeCorridors?: boolean;
  }): Vector2 {
    const { prng, placementValidator, extQuad, excludeCorridors = false } = params;
    const roomsInExtQuadMap = GeneratorUtils.getRoomsInCells(extQuad, excludeCorridors);
    const extRoomIds = Array.from(roomsInExtQuadMap.keys()).filter(
      (rid) => !placementValidator.isRoomOccupied(rid),
    );

    let extraction: Vector2;
    if (extRoomIds.length > 0) {
      const rid = extRoomIds[prng.nextInt(0, extRoomIds.length - 1)];
      const extCells = roomsInExtQuadMap.get(rid);
      if (extCells && extCells.length > 0) {
        const c = extCells[0];
        extraction = c;
        placementValidator.occupy(c, OccupantType.Extraction, rid);
        return { x: extraction.x, y: extraction.y };
      }
    }

    const available = extQuad.filter((c) => !placementValidator.isCellOccupied(c));
    const c = available.length > 0 ? available[0] : extQuad[0];
    const rid = `room-forced-ext-${c.x}-${c.y}`;
    c.roomId = rid;
    extraction = c;
    placementValidator.occupy(c, OccupantType.Extraction, rid);
    return { x: extraction.x, y: extraction.y };
  }
}
