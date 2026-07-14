import type { CampaignSoldier } from "@src/shared/campaign_types";
import { SOLDIER_NAMES } from "@src/engine/config/SoldierNames";
import type { PRNG } from "@src/shared/PRNG";

/**
 * Utility functions for roster management.
 */
export class RosterUtils {
  /**
   * Picks a random name from the curated list, avoiding duplicates if possible.
   */
  public static getRandomName(roster: CampaignSoldier[], prng?: PRNG): string {
    const existingNames = new Set(roster.map((s) => s.name));
    const availableNames = SOLDIER_NAMES.filter((n) => !existingNames.has(n));
    const pool = availableNames.length > 0 ? availableNames : SOLDIER_NAMES;

    if (!prng) {
      throw new Error("RosterUtils: PRNG is required for deterministic name generation.");
    }

    const index = Math.floor(prng.next() * pool.length);

    return pool[index];
  }
}
