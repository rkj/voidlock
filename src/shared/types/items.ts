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
  /**
   * The engine no longer sets this: a dropped artifact is its objective alone
   * (voidlock-219bz). Remove once no reader is left.
   */
  objectiveId?: string;
};

// --- Item & Equipment Definitions ---

export type ItemType = "Passive" | "Active";

export interface BaseItem {
  id: string;
  name: string;
  type: ItemType;
  description?: string;
  cost: number;
  hpBonus?: number;
  speedBonus?: number;
  accuracyBonus?: number;
  action?: "Heal" | "Grenade" | "Mine" | "Scanner" | "Sentry";
  healAmount?: number;
  damage?: number;
  fireRate?: number;
  accuracy?: number;
  range?: number;
}

export interface PassiveItem extends BaseItem {
  type: "Passive";
}

export interface HealItem extends BaseItem {
  type: "Active";
  action: "Heal";
  healAmount: number;
}

export interface SentryItem extends BaseItem {
  type: "Active";
  action: "Sentry";
  damage: number;
  fireRate: number;
  accuracy: number;
  range: number;
}

export interface GrenadeItem extends BaseItem {
  type: "Active";
  action: "Grenade";
}

export interface MineItem extends BaseItem {
  type: "Active";
  action: "Mine";
}

export interface ScannerItem extends BaseItem {
  type: "Active";
  action: "Scanner";
}

export type Item = PassiveItem | HealItem | SentryItem | GrenadeItem | MineItem | ScannerItem;

export type EquipmentState = {
  body?: string;
  feet?: string;
  rightHand?: string;
  leftHand?: string;
};

export { ItemLibrary } from "@src/content/libraries";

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

export { WeaponLibrary } from "@src/content/libraries";
