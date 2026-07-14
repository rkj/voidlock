import type { CampaignSoldier } from "@src/shared/campaign_types";
import { ArchetypeLibrary } from "@src/shared/types";
import type { PRNG } from "@src/shared/PRNG";
import { RosterUtils } from "./RosterUtils";

/**
 * Factory for creating campaign soldiers.
 */
export class SoldierFactory {
  /**
   * Creates a new campaign soldier from an archetype.
   * @param archetypeId ID of the archetype to use.
   * @param existingRoster Optional existing roster to avoid duplicate names and help with ID generation.
   * @param options Optional configuration for the new soldier.
   */
  public static createSoldier(
    archetypeId: string,
    existingRoster: CampaignSoldier[] = [],
    options: {
      id?: string;
      name?: string;
      prng?: PRNG;
    } = {},
  ): CampaignSoldier {
    const arch = ArchetypeLibrary[archetypeId];
    if (!arch) {
      throw new Error(`Invalid archetype ID: ${archetypeId}`);
    }

    const prng = options.prng;
    let finalId = options.id;
    if (!finalId) {
      if (!prng) {
        throw new Error("SoldierFactory: PRNG is required for deterministic ID generation when no ID is provided.");
      }
      finalId = `soldier_${Math.floor(prng.next() * 1000000)}`;
    }

    let finalName = options.name;
    if (!finalName) {
      if (!prng) {
        throw new Error("SoldierFactory: PRNG is required for random name generation when no name is provided.");
      }
      finalName = RosterUtils.getRandomName(existingRoster, prng);
    }

    return {
      id: finalId,
      name: finalName,
      archetypeId,
      hp: arch.baseHp,
      maxHp: arch.baseHp,
      soldierAim: arch.soldierAim,
      xp: 0,
      level: 1,
      kills: 0,
      missions: 0,
      status: "Healthy",
      recoveryTime: 0,
      equipment: {
        rightHand: arch.rightHand,
        leftHand: arch.leftHand,
        body: arch.body,
        feet: arch.feet,
      },
    };
  }
}
