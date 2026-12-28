import type { CampaignSoldier } from "@src/shared/campaign_types";
import { SOLDIER_NAMES } from "@src/engine/config/SoldierNames";
import type { PRNG } from "@src/shared/PRNG";

/**
 * Utility functions for roster management.
 */
export class RosterUtils {
  /**
   * Picks a random name from the curated list that nobody on the roster has.
   * Once all are taken, a name is numbered: "Hicks 2".
   */
  public static getRandomName(roster: CampaignSoldier[], prng?: PRNG): string {
    const existingNames = new Set(roster.map((s) => s.name));
    let pool = SOLDIER_NAMES.filter((n) => !existingNames.has(n));
    for (let number = 2; pool.length === 0; number++) {
      pool = SOLDIER_NAMES.map((n) => `${n} ${number}`).filter(
        (n) => !existingNames.has(n),
      );
    }

    if (!prng) {
      throw new Error("RosterUtils: PRNG is required for deterministic name generation.");
    }

    const index = Math.floor(prng.next() * pool.length);

    return pool[index];
  }
}
