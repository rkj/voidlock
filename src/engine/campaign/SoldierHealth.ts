import type { CampaignSoldier } from "@src/shared/campaign_types";
import { UnitUtils } from "@src/shared/utils/UnitUtils";

/**
 * A roster soldier's `hp` is their current health with gear; `maxHp` is their
 * own, without it.
 */
export function fullHealth(soldier: CampaignSoldier): number {
  return UnitUtils.calculateEffectiveStats(soldier).maxHp;
}

/** Fit for the next mission: full health and nothing left to explain. */
export function restoreHealth(soldier: CampaignSoldier): void {
  soldier.status = "Healthy";
  soldier.hp = fullHealth(soldier);
  delete soldier.woundCause;
}
