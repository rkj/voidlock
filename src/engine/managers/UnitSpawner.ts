import type {
  MapDefinition,
  Unit,
  SquadConfig,
  Vector2} from "@src/shared/types";
import {
  UnitState,
  ArchetypeLibrary,
} from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";
import type { PRNG } from "@src/shared/PRNG";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { MapUtils } from "@src/shared/utils/MapUtils";
import { StatsManager } from "./StatsManager";

export class UnitSpawner {
  constructor(private prng: PRNG) {}

  public spawnSquad(
    map: MapDefinition,
    squadConfig: SquadConfig,
    skipDeployment: boolean = true,
  ): Unit[] {
    const units: Unit[] = [];
    let unitCount = 1;

    // Collect available spawn positions
    let availableSpawns = [...MapUtils.getSquadSpawns(map)];
    if (availableSpawns.length === 0) {
      if (map.extraction) {
        availableSpawns = [map.extraction];
      } else {
        availableSpawns = [{ x: 0, y: 0 }];
      }
    }

    // Shuffle spawns for variety
    if (skipDeployment) {
      for (let i = availableSpawns.length - 1; i > 0; i--) {
        const j = this.prng.nextInt(0, i);
        [availableSpawns[i], availableSpawns[j]] = [
          availableSpawns[j],
          availableSpawns[i],
        ];
      }
    }

    squadConfig.soldiers.forEach((soldierConfig, index) => {
      const arch = ArchetypeLibrary[soldierConfig.archetypeId];
      if (!arch) return;

      // Rotate through available spawns if more units than tiles
      const startPos = availableSpawns[index % availableSpawns.length];

      const startX = startPos.x + 0.5;
      const startY = startPos.y + 0.5;

      const rightHand = soldierConfig.rightHand || arch.rightHand;
      const leftHand = soldierConfig.leftHand || arch.leftHand;
      const body = soldierConfig.body || arch.body;
      const feet = soldierConfig.feet || arch.feet;
      const activeWeaponId = rightHand || "";

      const tacticalNumber = soldierConfig.tacticalNumber || units.length + 1;
      const jitter = MathUtils.getDeterministicJitter(tacticalNumber - 1); // 0-indexed for jitter

      const skeleton: Unit = {
        id: asUnitId(soldierConfig.id || `${arch.id}-${unitCount++}`),
        name: soldierConfig.name || arch.name,
        tacticalNumber,
        archetypeId: arch.id,
        pos: {
          x: startX + jitter.x,
          y: startY + jitter.y,
        },
        visualJitter: jitter,
        hp: 0,
        innateMaxHp: soldierConfig.maxHp ?? soldierConfig.hp ?? arch.baseHp,
        maxHp: 0,
        level: soldierConfig.level,
        xp: soldierConfig.xp,
        state: UnitState.Idle,
        stats: {
          damage: arch.damage,
          fireRate: arch.fireRate,
          soldierAim: soldierConfig.soldierAim ?? arch.soldierAim,
          equipmentAccuracyBonus: 0,
          accuracy: arch.soldierAim,
          attackRange: arch.attackRange,
          speed: arch.speed,
        },
        rightHand,
        leftHand,
        body,
        feet,
        activeWeaponId,
        aiProfile: arch.aiProfile,
        engagementPolicy: "ENGAGE",
        engagementPolicySource: "Manual",
        commandQueue: [],
        aiEnabled: arch.id !== "vip",
        awaitingRescue: arch.id === "vip" ? true : undefined,
        kills: 0,
        damageDealt: 0,
        objectivesCompleted: 0,
        positionHistory: [],
        isDeployed: skipDeployment,
      };

      const statsManager = new StatsManager();
      const updated = statsManager.recalculateStats(skeleton);
      // A soldier at their base health was never hurt: gear comes on top of it.
      const unhurt =
        soldierConfig.hp === undefined || soldierConfig.hp === updated.innateMaxHp;
      updated.hp = unhurt ? updated.maxHp : (soldierConfig.hp ?? updated.maxHp);
      units.push(updated);
    });

    return units;
  }

  public spawnVIPs(map: MapDefinition): Unit[] {
    const units: Unit[] = [];
    const vipArch = ArchetypeLibrary["vip"];

    const squadSpawns = MapUtils.getSquadSpawns(map);
    const squadPos = squadSpawns.length > 0 ? squadSpawns[0] : { x: 0, y: 0 };
    const vipSpawnPositions = this.findVipStartPositions(map, squadPos, 1);

    vipSpawnPositions.forEach((startPos, idx) => {
      const jitter = MathUtils.getDeterministicJitter(4 + idx); // Offset to avoid overlapping with soldiers (1-4)

      const skeleton: Unit = {
        id: asUnitId(`vip-${idx + 1}`),
        name: vipArch.name,
        tacticalNumber: 0,
        archetypeId: "vip",
        pos: {
          x: startPos.x + 0.5 + jitter.x,
          y: startPos.y + 0.5 + jitter.y,
        },
        visualJitter: jitter,
        hp: 0,
        innateMaxHp: vipArch.baseHp,
        maxHp: 0,
        state: UnitState.Idle,
        stats: {
          damage: vipArch.damage,
          fireRate: vipArch.fireRate,
          soldierAim: vipArch.soldierAim,
          equipmentAccuracyBonus: 0,
          accuracy: vipArch.soldierAim,
          attackRange: vipArch.attackRange,
          speed: vipArch.speed,
        },
        aiProfile: vipArch.aiProfile,
        aiEnabled: false,
        awaitingRescue: true,
        commandQueue: [],
        kills: 0,
        damageDealt: 0,
        objectivesCompleted: 0,
        positionHistory: [],
        isDeployed: true,
      };

      const statsManager = new StatsManager();
      const updated = statsManager.recalculateStats(skeleton);
      updated.hp = Math.floor(updated.maxHp * 0.5);
      units.push(updated);
    });

    return units;
  }

  private findVipStartPositions(
    map: MapDefinition,
    squadPos: Vector2,
    count: number,
  ): Vector2[] {
    const rooms = new Map<string, Vector2[]>();
    map.cells.forEach((cell) => {
      if (
        cell.type === "Floor" &&
        cell.roomId?.startsWith("room-")
      ) {
        let arr = rooms.get(cell.roomId);
        if (!arr) {
          arr = [];
          rooms.set(cell.roomId, arr);
        }
        arr.push({ x: cell.x, y: cell.y });
      }
    });

    if (rooms.size === 0) return [map.extraction ?? { x: 0, y: 0 }];

    const squadQX = squadPos.x < map.width / 2 ? 0 : 1;
    const squadQY = squadPos.y < map.height / 2 ? 0 : 1;

    const candidateRooms: {
      roomId: string;
      dist: number;
      qx: number;
      qy: number;
    }[] = [];

    rooms.forEach((cells, roomId) => {
      const center = {
        x: cells.reduce((sum, c) => sum + c.x, 0) / cells.length,
        y: cells.reduce((sum, c) => sum + c.y, 0) / cells.length,
      };

      const qx = center.x < map.width / 2 ? 0 : 1;
      const qy = center.y < map.height / 2 ? 0 : 1;

      // Prefer rooms in different quadrants
      if (qx !== squadQX || qy !== squadQY) {
        candidateRooms.push({
          roomId,
          dist: MathUtils.getDistance(center, squadPos),
          qx,
          qy,
        });
      }
    });

    // Sort by distance descending (farthest first)
    candidateRooms.sort((a, b) => b.dist - a.dist);

    if (candidateRooms.length === 0) {
      // Fallback: any room except the one with squad spawn
      const squadRoomId = map.cells.find(
        (c) => c.x === Math.floor(squadPos.x) && c.y === Math.floor(squadPos.y),
      )?.roomId;
      const otherRooms = Array.from(rooms.keys()).filter(
        (id) => id !== squadRoomId,
      );
      if (otherRooms.length > 0) {
        return otherRooms.slice(0, count).map((id) => {
          const cells = rooms.get(id) ?? [];
          return cells.length > 0
            ? cells[this.prng.nextInt(0, cells.length - 1)]
            : { x: 0, y: 0 };
        });
      }
      return [map.extraction ?? { x: 0, y: 0 }];
    }

    const selectedRooms = candidateRooms.slice(0, count);
    return selectedRooms.map((r) => {
      const cells = rooms.get(r.roomId) ?? [];
      return cells.length > 0
        ? cells[this.prng.nextInt(0, cells.length - 1)]
        : { x: 0, y: 0 };
    });
  }
}
