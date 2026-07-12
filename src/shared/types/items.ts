import type { Vector2 } from "./geometry";

export type Mine = {
  id: string;
  pos: Vector2;
  damage: number;
  radius: number;
  ownerId: string;
};

export type Turret = {
  id: string;
  pos: Vector2;
  damage: number;
  fireRate: number;
  accuracy: number;
  attackRange: number;
  lastAttackTime?: number;
  lastAttackTarget?: Vector2;
  ownerId: string;
};

export type LootItem = {
  id: string;
  itemId: string;
  pos: Vector2;
  objectiveId?: string;
};

// --- Item & Equipment Definitions ---

export type ItemType = "Passive" | "Active";

export type Item = {
  id: string;
  name: string;
  type: ItemType;
  description?: string;
  // Passive effects
  hpBonus?: number;
  speedBonus?: number;
  accuracyBonus?: number;
  // Active effects
  action?: "Heal" | "Grenade" | "Mine" | "Scanner" | "Sentry";
  healAmount?: number; // amount of HP to recover
  // Sentry stats
  damage?: number;
  fireRate?: number;
  accuracy?: number;
  range?: number;
  cost: number;
};

export type EquipmentState = {
  body?: string;
  feet?: string;
  rightHand?: string;
  leftHand?: string;
};

export { ItemLibrary } from "../../content/libraries";

export type WeaponType = "Melee" | "Ranged";

export type Weapon = {
  id: string;
  name: string;
  type: WeaponType;
  description?: string;
  damage: number;
  fireRate: number; // ms
  accuracy: number; // Percentage modifier relative to soldierAim
  range: number;
  cost: number;
};

export { WeaponLibrary } from "../../content/libraries";
