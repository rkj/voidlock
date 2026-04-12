import type { Cell, ObjectiveDefinition, SpawnPoint, Vector2 } from "../../shared/types";
import type { PRNG } from "../../shared/PRNG";
import { PlacementValidator, OccupantType } from "./PlacementValidator";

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
      objectives.push({
        id: `obj-${objectives.length + 1}`,
        kind,
        targetCell: { x: c.x, y: c.y },
      });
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
        objectives.push({
          id: `obj-${objectives.length + 1}`,
          kind,
          targetCell: { x: c.x, y: c.y },
        });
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
      const available = floors.find((c) => !placementValidator.isCellOccupied(c)) ?? floors[floors.length - 1];
      const rid = `room-forced-enemy-fallback-${available.x}-${available.y}`;
      available.roomId = rid;
      spawnPoints.push({
        id: `sp-enemy-fallback`,
        pos: { x: available.x, y: available.y },
        radius: 1,
      });
      placementValidator.occupy(available, OccupantType.EnemySpawn, rid, false);
    }
  }

  /**
   * Places bonus loot in available floor cells.
   */
  public static placeLoot(params: {
    prng: PRNG;
    placementValidator: PlacementValidator;
    bonusLoot: Vector2[];
    floors: Cell[];
    count: number;
  }): void {
    const { prng, placementValidator, bonusLoot, floors, count } = params;
    
    const available = floors.filter((c) => !placementValidator.isCellOccupied(c));
    prng.shuffle(available);

    for (let i = 0; i < Math.min(count, available.length); i++) {
      const c = available[i];
      bonusLoot.push({ x: c.x, y: c.y });
      placementValidator.occupy(c, OccupantType.Loot, c.roomId, false);
    }
  }
}
