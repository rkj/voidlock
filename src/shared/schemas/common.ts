import { z } from "zod";

export const Vector2Schema = z.object({
  x: z.number(),
  y: z.number(),
});

export const WallDefinitionSchema = z.object({
  p1: Vector2Schema,
  p2: Vector2Schema,
});

/**
 * The four equipment slots, shared by campaign soldiers (nested as
 * `equipment`), squad configs, archetypes, and units (flat fields).
 * Single source of truth for the slot names (voidlock-i90fj).
 */
export const EquipmentSlotsSchema = z.object({
  rightHand: z.string().optional(),
  leftHand: z.string().optional(),
  body: z.string().optional(),
  feet: z.string().optional(),
});
