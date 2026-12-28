import { z } from "zod";
import { EquipmentSlotsSchema } from "./common";

export const SquadSoldierConfigSchema = EquipmentSlotsSchema.extend({
  id: z.string().optional(),
  name: z.string().optional(),
  tacticalNumber: z.number().optional(),
  archetypeId: z.string(),
  hp: z.number().optional(),
  maxHp: z.number().optional(),
  soldierAim: z.number().optional(),
  status: z.enum(["Healthy", "Wounded", "Dead"]).optional(),
  level: z.number().optional(),
  xp: z.number().optional(),
});

export const SquadConfigSchema = z.object({
  soldiers: z.array(SquadSoldierConfigSchema),
  inventory: z.record(z.string(), z.number()),
});
