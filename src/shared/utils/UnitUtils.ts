import type {
  SquadSoldierConfig,
  EquipmentState} from "@src/shared/types";
import {
  ArchetypeLibrary,
  ItemLibrary,
  WeaponLibrary
} from "@src/shared/types";
import type { CampaignSoldier } from "@src/shared/campaign_types";
import { SPEED_NORMALIZATION_CONST } from "@src/shared/constants";

/**
 * Shared utility for calculating effective soldier stats including equipment bonuses.
 */
export class UnitUtils {
  /**
   * Calculates the effective stats for a soldier based on their archetype and equipment.
   */
  public static calculateEffectiveStats(
    soldier: CampaignSoldier | SquadSoldierConfig,
    speedNormalization: number = SPEED_NORMALIZATION_CONST
  ) {
    const arch = ArchetypeLibrary[soldier.archetypeId];
    if (!arch) {
      return {
        maxHp: 0,
        speed: 0,
        accuracy: 0,
        damage: 0,
        fireRate: 0,
        attackRange: 0,
        fireRateDisplay: "0",
      };
    }

    let maxHp = arch.baseHp;
    let speed = arch.speed;
    let accuracy = arch.soldierAim;

    // Use current soldier values if they exist (for levels/campaign)
    // A mission unit's maxHp already counts its gear; its own is innateMaxHp.
    if ("innateMaxHp" in soldier && typeof soldier.innateMaxHp === "number") {
      maxHp = soldier.innateMaxHp;
    } else if ("maxHp" in soldier && soldier.maxHp !== undefined) {
      maxHp = soldier.maxHp;
    }
    if ("soldierAim" in soldier && soldier.soldierAim !== undefined) {
      accuracy = soldier.soldierAim;
    }

    // Apply equipment bonuses
    const equipment = this.getEquipment(soldier);
    const slots = [
      equipment.body,
      equipment.feet,
      equipment.rightHand,
      equipment.leftHand,
    ];

    slots.forEach((id) => {
      if (!id) return;
      const item = ItemLibrary[id];
      if (item) {
        if (item.hpBonus) maxHp += item.hpBonus;
        if (item.speedBonus) speed += item.speedBonus;
        if (item.accuracyBonus) accuracy += item.accuracyBonus;
      }
    });

    // Default weapon stats from archetype or right hand
    const weaponId = equipment.rightHand || "";
    const weapon = WeaponLibrary[weaponId];

    let damage = arch.damage;
    let attackRange = arch.attackRange;
    let fireRate = arch.fireRate;
    let weaponAccuracy = 0;

    if (weapon) {
      damage = weapon.damage;
      attackRange = weapon.range;
      fireRate = weapon.fireRate;
      weaponAccuracy = weapon.accuracy || 0;
    }

    // Calculate effective fire rate based on speed
    const effectiveFireRate =
      fireRate * (speed > 0 ? speedNormalization / speed : 1);
    const fireRateDisplay =
      effectiveFireRate > 0 ? (1000 / effectiveFireRate).toFixed(1) : "0";

    return {
      maxHp,
      speed,
      accuracy: accuracy + weaponAccuracy,
      damage,
      fireRate: effectiveFireRate,
      attackRange,
      fireRateDisplay,
    };
  }

  private static getEquipment(
    soldier: CampaignSoldier | SquadSoldierConfig
  ): EquipmentState {
    if ("equipment" in soldier) {
      return (soldier).equipment;
    }
    return {
      rightHand: (soldier).rightHand,
      leftHand: (soldier).leftHand,
      body: (soldier).body,
      feet: (soldier).feet,
    };
  }
}
