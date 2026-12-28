import type { CampaignState, CampaignSoldier } from "@src/shared/campaign_types";
import {
  DEFAULT_ARCHETYPES,
  CAMPAIGN_DEFAULTS,
} from "@src/engine/config/CampaignDefaults";
import { SoldierFactory } from "./SoldierFactory";
import { fullHealth, restoreHealth } from "./SoldierHealth";
import type { PRNG } from "@src/shared/PRNG";

/**
 * Handles roster-related logic for the campaign.
 */
export class RosterManager {
  /**
   * Generates the initial roster of soldiers for a new campaign.
   * @param prng Optional PRNG for random generation.
   * @param unlockedArchetypes Optional list of available archetypes. Defaults to DEFAULT_ARCHETYPES.
   */
  public static generateInitialRoster(
    prng: PRNG,
    unlockedArchetypes?: string[],
  ): CampaignSoldier[] {
    const archetypes = (unlockedArchetypes && unlockedArchetypes.length > 0) 
      ? unlockedArchetypes 
      : [...DEFAULT_ARCHETYPES];
    const roster: CampaignSoldier[] = [];

    for (let i = 0; i < CAMPAIGN_DEFAULTS.INITIAL_ROSTER_SIZE; i++) {
      const archId = archetypes[i % archetypes.length];
      // Use SoldierFactory to ensure uniform generation
      const soldier = SoldierFactory.createSoldier(archId, roster, {
        id: `soldier_${i}`,
        prng,
      });
      roster.push(soldier);
    }
    return roster;
  }

  /**
   * The roster cap counts living soldiers only: the dead take no place.
   */
  public static hasSpace(state: CampaignState): boolean {
    const living = state.roster.filter((s) => s.status !== "Dead").length;
    return living < CAMPAIGN_DEFAULTS.MAX_ROSTER_SIZE;
  }

  /**
   * Adds a soldier to the roster, enforcing the roster size cap.
   * Shared by paid recruitment and event rewards.
   */
  public static addSoldier(
    state: CampaignState,
    archetypeId: string,
    prng: PRNG,
    name?: string,
  ): CampaignSoldier {
    if (!RosterManager.hasSpace(state)) {
      throw new Error(
        `Roster is full (max ${CAMPAIGN_DEFAULTS.MAX_ROSTER_SIZE} soldiers).`,
      );
    }

    const soldier = SoldierFactory.createSoldier(archetypeId, state.roster, {
      name,
      prng,
    });
    state.roster.push(soldier);
    return soldier;
  }

  /**
   * Recruits a new soldier.
   */
  public static recruitSoldier(
    state: CampaignState,
    archetypeId: string,
    prng: PRNG,
    name?: string,
  ): string {
    const COST = CAMPAIGN_DEFAULTS.RECRUIT_COST;
    if (state.scrap < COST) {
      throw new Error("Not enough Credits to recruit a soldier.");
    }

    const soldierName = name ?? `Recruit ${state.roster.length + 1}`;
    const soldier = RosterManager.addSoldier(state, archetypeId, prng, soldierName);
    state.scrap -= COST;

    return soldier.id;
  }

  /**
   * Revives a dead soldier. Only the Clone death rule allows it, and only
   * while there is room for another living soldier.
   */
  public static reviveSoldier(state: CampaignState, soldierId: string): boolean {
    const COST = CAMPAIGN_DEFAULTS.REVIVE_COST;
    if (
      state.scrap < COST ||
      state.rules.deathRule !== "Clone" ||
      !RosterManager.hasSpace(state)
    ) {
      return false;
    }

    const soldier = state.roster.find((s) => s.id === soldierId);
    if (soldier?.status !== "Dead") {
      return false;
    }

    restoreHealth(soldier);
    state.scrap -= COST;

    return true;
  }

  /**
   * Renames a soldier.
   */
  public static renameSoldier(
    state: CampaignState,
    soldierId: string,
    newName: string,
  ): void {
    const soldier = state.roster.find((s) => s.id === soldierId);
    if (soldier) {
      soldier.name = newName;
    }
  }

  /**
   * Heals a wounded soldier.
   */
  public static healSoldier(
    state: CampaignState,
    soldierId: string,
    cost: number,
  ): boolean {
    if (state.scrap < cost) {
      return false;
    }

    const soldier = state.roster.find((s) => s.id === soldierId);
    if (soldier?.status !== "Wounded") {
      return false;
    }

    restoreHealth(soldier);
    state.scrap -= cost;

    return true;
  }

  /**
   * Updates a soldier's equipment.
   */
  public static updateSoldierEquipment(
    state: CampaignState,
    soldierId: string,
    equipment: Partial<CampaignSoldier["equipment"]>,
  ): void {
    const soldier = state.roster.find((s) => s.id === soldierId);
    if (!soldier) return;

    const before = fullHealth(soldier);
    soldier.equipment = { ...soldier.equipment, ...equipment };
    // Current health moves with what the gear adds, so a fit soldier stays fit.
    if (soldier.hp > 0) {
      const after = fullHealth(soldier);
      soldier.hp = Math.min(after, Math.max(1, soldier.hp + after - before));
    }
  }
}
