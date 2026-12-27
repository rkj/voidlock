import type { Enemy, EnemyType, Vector2 } from "@src/shared/types";
import { EnemyArchetypeLibrary, UnitState } from "@src/shared/types";
import type { EnemyId } from "@src/shared/types/ids";
import { StatsManager } from "./managers/StatsManager";

/** A new enemy of `type`, at full health and idle. */
export function createEnemy(spec: {
  id: EnemyId;
  type: EnemyType;
  pos: Vector2;
  jitter: Vector2;
  difficulty: number;
}): Enemy {
  const { id, type, pos, jitter, difficulty } = spec;
  const arch = EnemyArchetypeLibrary[type];
  return {
    id,
    pos,
    visualJitter: jitter,
    hp: arch.hp,
    maxHp: arch.hp,
    type: arch.type,
    damage: arch.damage,
    fireRate: StatsManager.normalizeFireRate(arch.fireRate, arch.speed),
    accuracy: arch.accuracy,
    attackRange: arch.attackRange,
    speed: arch.speed,
    difficulty,
    state: UnitState.Idle,
  };
}
