import type { Unit, UnitStats } from "@src/shared/types";
import {
  ArchetypeLibrary,
  ItemLibrary,
  WeaponLibrary,
} from "@src/shared/types";
import {
  SPEED_NORMALIZATION_CONST,
  MIN_UNIT_SPEED,
} from "@src/engine/config/GameConstants";

export class StatsManager {
  constructor(private readonly artifactSpeedBonus?: number) {}

  public static normalizeFireRate(baseFireRate: number, speed: number): number {
    return baseFireRate * (speed > 0 ? SPEED_NORMALIZATION_CONST / speed : 1);
  }

  /**
   * Recalculates a unit's derived stats (Speed, HP, Accuracy, Fire Rate) based on its
   * base archetype, equipped items, and carried objectives.
   *
   * Formula:
   * - Speed = Base + Item Bonuses + Burden
   * - Max HP = Base + Item Bonuses
   * - Accuracy = Base Aim + Weapon Accuracy + Equipment Bonus
   * - Fire Rate = Weapon Fire Rate * (Normalization / Speed)
   *
   * @param unit The unit to update
   * @returns A new unit reference if stats changed, otherwise the original reference.
   */
  public recalculateStats(unit: Unit): Unit {
    const arch = ArchetypeLibrary[unit.archetypeId];
    if (!arch) return unit;

    let hpBonus = 0;
    let speedBonus = 0;
    let equipmentAccuracyBonus = 0;

    const slots = [unit.body, unit.feet, unit.rightHand, unit.leftHand];
    slots.forEach((itemId) => {
      if (itemId) {
        const item = ItemLibrary[itemId];
        if (item) {
          hpBonus += item.hpBonus || 0;
          speedBonus += item.speedBonus || 0;
          equipmentAccuracyBonus += item.accuracyBonus || 0;
        }
      }
    });

    // Apply carried objective (artifact) burden
    if (unit.carriedObjectiveId) {
      // For now all carried objectives are assumed to be "artifact_heavy"
      const item = ItemLibrary["artifact_heavy"];
      if (item) {
        speedBonus += this.artifactSpeedBonus ?? item.speedBonus ?? 0;
        equipmentAccuracyBonus += item.accuracyBonus || 0;
      }
    }

    const nextStats: UnitStats = {
      ...unit.stats,
      speed: Math.max(MIN_UNIT_SPEED, arch.speed + speedBonus),
      equipmentAccuracyBonus,
    };

    // Update weapon-dependent stats
    const weaponId = unit.activeWeaponId || unit.rightHand || "";
    const weapon = WeaponLibrary[weaponId];
    if (weapon) {
      nextStats.damage = weapon.damage;
      nextStats.attackRange = weapon.range;
      nextStats.accuracy =
        nextStats.soldierAim +
        (weapon.accuracy || 0) +
        nextStats.equipmentAccuracyBonus;
      nextStats.fireRate = StatsManager.normalizeFireRate(weapon.fireRate, nextStats.speed);
    } else {
      nextStats.damage = arch.damage;
      nextStats.attackRange = arch.attackRange;
      nextStats.accuracy = nextStats.soldierAim + equipmentAccuracyBonus;
      nextStats.fireRate = arch.fireRate;
    }

    const nextMaxHp = (unit.innateMaxHp || arch.baseHp) + hpBonus;

    // Check if anything actually changed
    if (
      unit.maxHp === nextMaxHp &&
      this.compareStats(unit.stats, nextStats)
    ) {
      return unit;
    }

    return {
      ...unit,
      maxHp: nextMaxHp,
      stats: nextStats,
    };
  }

  /**
   * Performs an efficient deep equality check on UnitStats properties.
   * Since UnitStats is flat and numeric, this is much faster than JSON.stringify.
   */
  private compareStats(a: UnitStats, b: UnitStats): boolean {
    return (
      a.damage === b.damage &&
      a.fireRate === b.fireRate &&
      a.accuracy === b.accuracy &&
      a.soldierAim === b.soldierAim &&
      a.attackRange === b.attackRange &&
      a.speed === b.speed &&
      a.equipmentAccuracyBonus === b.equipmentAccuracyBonus
    );
  }
}
