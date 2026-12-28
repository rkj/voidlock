import type { CampaignSoldier } from "@src/shared/campaign_types";
import type { SquadSoldierConfig } from "@src/shared/types";

/**
 * A roster soldier as a mission takes them. Every screen that fills a slot
 * uses this, so a deployment card shows the roster's own figures
 * (voidlock-zgfvh).
 */
export function toSquadSoldier(s: CampaignSoldier): SquadSoldierConfig {
  return {
    id: s.id,
    name: s.name,
    archetypeId: s.archetypeId,
    hp: s.hp,
    maxHp: s.maxHp,
    level: s.level,
    xp: s.xp,
    soldierAim: s.soldierAim,
    rightHand: s.equipment.rightHand,
    leftHand: s.equipment.leftHand,
    body: s.equipment.body,
    feet: s.equipment.feet,
  };
}
