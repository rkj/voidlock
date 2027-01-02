import type { Vector2 } from "./geometry";
import type { UnitId, EnemyId, DoorId, ItemId, LootId } from "./ids";
import type { WorldPos } from "./geometry";
import type { EquipmentState } from "./items";

export enum UnitState {
  Idle = "Idle",
  Moving = "Moving",
  Attacking = "Attacking",
  WaitingForDoor = "Waiting for Door",
  Channeling = "Channeling",
  Extracted = "Extracted",
  Dead = "Dead",
}

export enum AIProfile {
  STAND_GROUND = "STAND_GROUND",
  RUSH = "RUSH",
  RETREAT = "RETREAT",
}

export type ChannelingState = {
  action: "Extract" | "Collect" | "Pickup" | "UseItem";
  remaining: number; // ms
  totalDuration: number; // ms
  targetId?: string; // ID of object/objective being interacted with
};

export type AIPlan = {
  behavior: string; // Which behavior produced this plan ("Exploring", "Kiting", "Rushing", etc.)
  goal: Vector2; // The final destination
  committedUntil: number; // Game time (state.t) until which this plan cannot be overridden by same-or-lower priority
  priority: number; // Priority level: 0=Safety, 1=Interaction, 2=Combat, 3=Objective, 4=Exploration
};

export type EngagementPolicy = "ENGAGE" | "IGNORE" | "AVOID";

export type Entity = {
  id: string;
  pos: Vector2;
  hp: number;
  maxHp: number;
  visualJitter?: Vector2;
};

/**
 * Interface for entities that can be moved by the MovementManager.
 * Shared by Units and Enemies.
 */
export interface IMovableEntity {
  id: string;
  pos: Vector2;
  targetPos?: Vector2;
  path?: Vector2[];
  visualJitter?: Vector2;
  state?: UnitState;
}

export type Attacker = {
  id: string;
  pos: Vector2;
  hp?: number;
  lastAttackTime?: number;
  lastAttackTarget?: Vector2;
};

/** The alien's type, or the blast that did it. */
export type DeathCause = EnemyType | "grenade" | "mine";

export type UnitStats = {
  damage: number;
  fireRate: number;
  accuracy: number;
  soldierAim: number;
  attackRange: number;
  speed: number;
  equipmentAccuracyBonus: number;
};

export type Unit = Entity & EquipmentState & {
  id: UnitId;
  name?: string;
  tacticalNumber?: number;
  state: UnitState;
  stats: UnitStats;
  path?: Vector2[];
  targetPos?: Vector2;
  activeWeaponId?: string;
  engagementPolicy?: EngagementPolicy;
  engagementPolicySource?: "Manual" | "Autonomous";
  /** What to give back once the AI stops holding this unit's fire. */
  heldPolicy?: {
    policy?: EngagementPolicy;
    source?: "Manual" | "Autonomous";
  };
  aiProfile: AIProfile;
  commandQueue: Command[];
  lastAttackTarget?: Vector2;
  lastAttackTime?: number;
  forcedTargetId?: string;
  explorationTarget?: Vector2;
  activePlan?: AIPlan | null;
  positionHistory: Vector2[];
  /**
   * Enemies this unit has backed away from, by id: true once that back-off is
   * over.
   */
  backedOff?: Record<string, boolean>;
  /** Enemies this unit has already run to the squad for when caught alone. */
  groupedFor?: Record<string, true>;
  aiEnabled?: boolean;
  /**
   * Prologue only: set once the tutorial alien has been seen, when the soldier
   * stops exploring by itself. A player's Explore order clears it.
   */
  waitsForOrders?: boolean;
  /** Set on a VIP until a soldier reaches it. */
  awaitingRescue?: boolean;
  activeCommand?: Command;
  channeling?: ChannelingState;
  /** This tick the soldier would have started extracting, but saw a threat. */
  extractionBlockedByThreat?: boolean;
  archetypeId: string;
  innateMaxHp: number; // Max HP including level bonuses, excluding equipment
  // The campaign soldier's rank and experience, for the screens.
  level?: number;
  xp?: number;
  /** What dealt the killing blow, and the mission time in ms. */
  killedBy?: DeathCause;
  diedAt?: number;
  carriedObjectiveId?: string;
  kills: number;
  damageDealt: number;
  objectivesCompleted: number;
  isDeployed?: boolean;
};

export type Archetype = EquipmentState & {
  id: string;
  name: string;
  baseHp: number;
  damage: number;
  fireRate: number; // ms
  accuracy: number; // Hit chance percentage at 5 tiles (DEPRECATED)
  soldierAim: number; // Base hit percentage (0-100)
  attackRange: number;
  speed: number; // Speed factor (x10 integer, e.g. 15 = 1.5 tiles/s)
  aiProfile: AIProfile;
};

export { ArchetypeLibrary } from "@src/content/libraries";

export enum EnemyType {
  XenoMite = "xeno-mite",
  WarriorDrone = "warrior-drone",
  PraetorianGuard = "praetorian-guard",
  SpitterAcid = "spitter-acid",
  SwarmMelee = "swarm-melee",
  Hive = "hive",
  Boss = "boss",
  AlienScout = "alien-scout",
  Grunt = "grunt",
  Melee = "melee",
  Tutorial = "tutorial",
  Lurker = "lurker",
  AcidMarksman = "acid-marksman",
  BroodTender = "brood-tender",
  Breacher = "breacher",
  SignalLeech = "signal-leech",
}

export { EnemyArchetypeLibrary } from "@src/content/libraries";

/**
 * A Lurker's hunt. It seeks an ambush cell, waits there, pursues what comes
 * close and returns. All of it travels with snapshots.
 */
export type AmbushState = {
  phase: "Seeking" | "Waiting" | "Pursuing" | "Returning";
  /** The reserved waiting cell. */
  cell: Vector2;
  /** Game time the phase began. */
  since: number;
  targetId?: UnitId;
  lastSeenAt?: number;
  lastSeenCell?: Vector2;
};

/** An Acid Marksman's shot being lined up; the screen draws it. */
export type AimState = {
  targetId: UnitId;
  startedAt: number;
  /** Game time the shot leaves, if the line of fire holds until then. */
  completesAt: number;
};

export type MarksmanState = {
  /** Where a soldier was last seen, until the Marksman has gone to look. */
  lastSeenCell?: Vector2;
  blockedSince?: number;
  /** The firing position it is moving to; it cannot shoot on the way. */
  relocatingTo?: Vector2;
};

/** A Brood Tender healing another alien; the screen draws it. */
export type HealChannel = {
  targetId: EnemyId;
  startedAt: number;
  /** Game time the health arrives, if nothing interrupts. */
  completesAt: number;
  /** The Tender's own health at the start: any loss interrupts. */
  hp: number;
};

/** A Breacher breaking a door down; the screen draws it. */
export type BreachState = {
  doorId: string;
  startedAt: number;
  /** Game time the door gives way, unless it is opened first. */
  completesAt: number;
};

export type BreacherState = {
  /** There is no soldier it can get to, so it opens doors like other aliens. */
  idle?: boolean;
  /** Game time it can next start on a door. */
  readyAt?: number;
};

/** A Signal Leech's hunt for a sentry. */
export type LeechState = {
  /** The sentry it is after; the screen draws the link. */
  turretId?: string;
  /** It is in place and shooting the sentry. */
  firing?: boolean;
  /** When it last saw the sentry, and last got closer to it. */
  seenAt?: number;
  progressAt?: number;
  /** The fewest steps to the sentry it has been. */
  bestSteps?: number;
  /** Sentries it has given up on, until when. */
  ignored?: { turretId: string; until: number }[];
};

export type Enemy = Entity & {
  id: EnemyId;
  type: EnemyType;
  state: UnitState;
  damage: number;
  fireRate: number;
  accuracy: number;
  attackRange: number;
  speed: number;
  difficulty: number;
  path?: Vector2[];
  targetPos?: Vector2;
  lastAttackTime?: number;
  lastAttackTarget?: Vector2;
  forcedTargetId?: string;
  targetLockUntil?: number;
  isTargeted?: boolean;
  targetIndex?: number;
  ambush?: AmbushState;
  marksman?: MarksmanState;
  aim?: AimState;
  healChannel?: HealChannel;
  /** Game time the Tender can next start a heal. */
  healReadyAt?: number;
  breacher?: BreacherState;
  breach?: BreachState;
  leech?: LeechState;
  /** The tutorial alien only: the order it is still waiting for. */
  awaitsOrder?: "IGNORE" | "ENGAGE";
};

export type SquadSoldierConfig = EquipmentState & {
  id?: string;
  name?: string;
  tacticalNumber?: number;
  archetypeId: string;
  hp?: number;
  maxHp?: number;
  soldierAim?: number;
  status?: "Healthy" | "Wounded" | "Dead";
  level?: number;
  xp?: number;
};

export type SquadConfig = {
  soldiers: SquadSoldierConfig[];
  inventory: { [itemId: string]: number };
};

// --- Command Protocol ---

export enum CommandType {
  MOVE_TO = "MOVE_TO",
  OPEN_DOOR = "OPEN_DOOR",
  LOCK_DOOR = "LOCK_DOOR",
  SET_ENGAGEMENT = "SET_ENGAGEMENT",
  STOP = "STOP",
  RESUME_AI = "RESUME_AI",
  USE_ITEM = "USE_ITEM",
  OVERWATCH_POINT = "OVERWATCH_POINT",
  EXPLORE = "EXPLORE",
  PICKUP = "PICKUP",
  ESCORT_UNIT = "ESCORT_UNIT",
  EXTRACT = "EXTRACT",
  TOGGLE_DEBUG_OVERLAY = "TOGGLE_DEBUG_OVERLAY",
  TOGGLE_LOS_OVERLAY = "TOGGLE_LOS_OVERLAY",
  DEBUG_FORCE_WIN = "DEBUG_FORCE_WIN",
  DEBUG_FORCE_LOSE = "DEBUG_FORCE_LOSE",
  START_MISSION = "START_MISSION",
  DEPLOY_UNIT = "DEPLOY_UNIT",
  UNDEPLOY_UNIT = "UNDEPLOY_UNIT",
}

export type MoveCommand = {
  type: CommandType.MOVE_TO;
  unitIds: UnitId[];
  target: WorldPos;
  queue?: boolean;
  label?: string;
};

export type ExtractCommand = {
  type: CommandType.EXTRACT;
  unitIds: UnitId[];
  queue?: boolean;
  label?: string;
};

export type EscortUnitCommand = {
  type: CommandType.ESCORT_UNIT;
  unitIds: UnitId[];
  targetId: UnitId;
  queue?: boolean;
  label?: string;
};

export type OverwatchPointCommand = {
  type: CommandType.OVERWATCH_POINT;
  unitIds: UnitId[];
  target: WorldPos;
  queue?: boolean;
  label?: string;
};

export type ExploreCommand = {
  type: CommandType.EXPLORE;
  unitIds: UnitId[];
  queue?: boolean;
  label?: string;
};
export type OpenDoorCommand = {
  type: CommandType.OPEN_DOOR;
  unitIds: UnitId[];
  doorId: DoorId;
  queue?: boolean;
  label?: string;
};
export type LockDoorCommand = {
  type: CommandType.LOCK_DOOR;
  unitIds: UnitId[];
  doorId: DoorId;
  queue?: boolean;
  label?: string;
};
export type SetEngagementCommand = {
  type: CommandType.SET_ENGAGEMENT;
  unitIds: UnitId[];
  mode: EngagementPolicy;
  queue?: boolean;
  label?: string;
};
export type StopCommand = {
  type: CommandType.STOP;
  unitIds: UnitId[];
  queue?: boolean;
  label?: string;
};
export type ResumeAiCommand = {
  type: CommandType.RESUME_AI;
  unitIds: UnitId[];
  queue?: boolean;
  label?: string;
};

export type UseItemCommand = {
  type: CommandType.USE_ITEM;
  unitIds: UnitId[];
  itemId: ItemId;
  target?: WorldPos;
  targetUnitId?: UnitId | EnemyId; // heal targets a unit; grenade may target an enemy
  queue?: boolean;
  label?: string;
};

export type PickupCommand = {
  type: CommandType.PICKUP;
  unitIds: UnitId[];
  lootId: LootId;
  queue?: boolean;
  label?: string;
};

export type ToggleDebugOverlayCommand = {
  type: CommandType.TOGGLE_DEBUG_OVERLAY;
  enabled: boolean;
  label?: string;
};

export type ToggleLosOverlayCommand = {
  type: CommandType.TOGGLE_LOS_OVERLAY;
  enabled: boolean;
  label?: string;
};

export type DebugForceWinCommand = {
  type: CommandType.DEBUG_FORCE_WIN;
  label?: string;
};

export type DebugForceLoseCommand = {
  type: CommandType.DEBUG_FORCE_LOSE;
  label?: string;
};

export type DeployUnitCommand = {
  type: CommandType.DEPLOY_UNIT;
  unitId: UnitId;
  target: WorldPos;
  label?: string;
};

export type UndeployUnitCommand = {
  type: CommandType.UNDEPLOY_UNIT;
  unitId: UnitId;
  label?: string;
};

export type StartMissionCommand = {
  type: CommandType.START_MISSION;
  label?: string;
};

export type Command =
  | MoveCommand
  | OpenDoorCommand
  | LockDoorCommand
  | SetEngagementCommand
  | StopCommand
  | ResumeAiCommand
  | UseItemCommand
  | OverwatchPointCommand
  | ExploreCommand
  | PickupCommand
  | EscortUnitCommand
  | ExtractCommand
  | ToggleDebugOverlayCommand
  | ToggleLosOverlayCommand
  | DebugForceWinCommand
  | DebugForceLoseCommand
  | DeployUnitCommand
  | UndeployUnitCommand
  | StartMissionCommand;

export const UnitStyle = {
  Sprites: "Sprites",
  TacticalIcons: "TacticalIcons",
} as const;
export type UnitStyle = (typeof UnitStyle)[keyof typeof UnitStyle];
