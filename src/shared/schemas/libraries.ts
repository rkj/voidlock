import { z } from "zod";
import { EquipmentSlotsSchema } from "./common";
import { AIProfile, EnemyType } from "@src/shared/types/units";

export const ArchetypeSchema = z.object({
  id: z.string(),
  name: z.string(),
  baseHp: z.number().int().positive(),
  damage: z.number().int().nonnegative(),
  fireRate: z.number().int().nonnegative(),
  accuracy: z.number().int().nonnegative(),
  soldierAim: z.number().int().nonnegative(),
  attackRange: z.number().int().nonnegative(),
  speed: z.number().int().positive(),
  aiProfile: z.nativeEnum(AIProfile),
}).extend(EquipmentSlotsSchema.shape);

export const EnemyArchetypeSchema = z.object({
  type: z.nativeEnum(EnemyType),
  hp: z.number().int().nonnegative(),
  damage: z.number().int().nonnegative(),
  fireRate: z.number().int().nonnegative(),
  accuracy: z.number().int().nonnegative(),
  attackRange: z.number().int().nonnegative(),
  speed: z.number().int().nonnegative(),
  ai: z.enum(["Melee", "Ranged", "Ambush", "Marksman", "Tender", "Breach", "Leech"]),
});

export const ItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(["Passive", "Active"]),
  description: z.string().optional(),
  hpBonus: z.number().int().optional(),
  speedBonus: z.number().int().optional(),
  accuracyBonus: z.number().int().optional(),
  action: z.enum(["Heal", "Grenade", "Mine", "Scanner", "Sentry"]).optional(),
  healAmount: z.number().int().positive().optional(),
  damage: z.number().int().positive().optional(),
  fireRate: z.number().int().positive().optional(),
  accuracy: z.number().int().nonnegative().optional(),
  range: z.number().int().positive().optional(),
  cost: z.number().int().nonnegative(),
});

export const WeaponSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(["Melee", "Ranged"]),
  description: z.string().optional(),
  damage: z.number().int().nonnegative(),
  fireRate: z.number().int().nonnegative(),
  accuracy: z.number().int(),
  range: z.number().int().nonnegative(),
  cost: z.number().int().nonnegative(),
});
