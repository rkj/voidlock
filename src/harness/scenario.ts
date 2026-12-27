/** What the mission sweep and the campaign runner share. */
import type { CampaignSoldier } from "@src/shared/campaign_types";
import { ItemLibrary, type SquadConfig } from "@src/shared/types";

export const DIFFICULTIES = [
  "Simulation",
  "Clone",
  "Standard",
  "Ironman",
] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const PLAYERS = ["autonomous", "tactical"] as const;

/** At most two of each, as the equipment screen allows. */
export const LOADOUT: Record<string, number> = { medkit: 2, frag_grenade: 2 };

/** "medkit=2,mine=1": what the squad of a sweep carries. */
export function parseLoadout(raw: string): Record<string, number> {
  const loadout: Record<string, number> = {};
  for (const part of raw.split(",")) {
    const [id, count] = part.split("=");
    const n = Number(count);
    if (!ItemLibrary[id]?.action || !Number.isInteger(n) || n < 0 || n > 2) {
      throw new Error(`Invalid --loadout entry (item=0..2): ${part}`);
    }
    loadout[id] = n;
  }
  return loadout;
}

/**
 * A well spread 32-bit seed. The game's PRNG draws nearly the same first
 * numbers from neighbouring seeds, so sequential seeds are not samples.
 */
export function spreadSeed(...parts: number[]): number {
  let h = 0x811c9dc5;
  for (const part of parts) {
    h = Math.imul(h ^ part, 0x01000193);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    h ^= h >>> 15;
  }
  return h >>> 0;
}

/** A roster's soldiers as the client hands them to the engine. */
export function squadFrom(
  soldiers: CampaignSoldier[],
  inventory: Record<string, number>,
): SquadConfig {
  return {
    soldiers: soldiers.map((s) => ({
      id: s.id,
      name: s.name,
      archetypeId: s.archetypeId,
      hp: s.hp,
      maxHp: s.maxHp,
      soldierAim: s.soldierAim,
      rightHand: s.equipment.rightHand,
      leftHand: s.equipment.leftHand,
      body: s.equipment.body,
      feet: s.equipment.feet,
      status: s.status,
    })),
    inventory: { ...inventory },
  };
}

/** Shards took every n-th case, so reading them in turn restores the order. */
export function mergeShards<T>(shards: T[][]): T[] {
  const merged: T[] = [];
  for (let i = 0; shards.some((s) => i < s.length); i++) {
    for (const shard of shards) if (i < shard.length) merged.push(shard[i]);
  }
  return merged;
}
