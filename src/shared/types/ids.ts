import { z } from "zod";

/**
 * Branded entity id types (voidlock-i90fj).
 *
 * Every id on the wire used to be a bare string, so a swapped argument
 * (e.g. passing a door id where a unit id is expected) type-checked and
 * failed at runtime as a silent lookup miss — which in a deterministic
 * replay system means divergent replays instead of errors.
 *
 * Ids are minted via the `as*Id` helpers (or by zod schema parsing, which
 * shares the same brand) at the few creation/boundary sites: factories,
 * spawners, map load, schema parse. A branded id is still a string at
 * runtime and can be passed anywhere a string is accepted.
 */

export const UnitIdSchema = z.string().brand<"UnitId">();
export type UnitId = z.infer<typeof UnitIdSchema>;

export const EnemyIdSchema = z.string().brand<"EnemyId">();
export type EnemyId = z.infer<typeof EnemyIdSchema>;

export const DoorIdSchema = z.string().brand<"DoorId">();
export type DoorId = z.infer<typeof DoorIdSchema>;

export const ItemIdSchema = z.string().brand<"ItemId">();
export type ItemId = z.infer<typeof ItemIdSchema>;

export const LootIdSchema = z.string().brand<"LootId">();
export type LootId = z.infer<typeof LootIdSchema>;

export function asUnitId(id: string): UnitId {
  return UnitIdSchema.parse(id);
}

export function asEnemyId(id: string): EnemyId {
  return EnemyIdSchema.parse(id);
}

export function asDoorId(id: string): DoorId {
  return DoorIdSchema.parse(id);
}

export function asItemId(id: string): ItemId {
  return ItemIdSchema.parse(id);
}

export function asLootId(id: string): LootId {
  return LootIdSchema.parse(id);
}
