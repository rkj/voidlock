export const GAMEPLAY_CONSTANTS = {
  // Hive Health and Difficulty
  HIVE: {
    // voidlock-5j5ys: was 1000 — under continuously scaling waves the boss
    // hive's kill time exceeded what a 4-soldier squad survives (0 boss
    // wins in ~20 autonomous campaigns). Hives deal no damage themselves;
    // the fight comes from the waves defending them.
    BOSS_HP: 700,
    ELITE_HP: 500,
    NORMAL_HP: 500,
    BOSS_DIFFICULTY: 20,
    ELITE_DIFFICULTY: 15,
    NORMAL_DIFFICULTY: 10,
    /**
     * A cell counts as a firing position on a hive when it sees it within this
     * many tiles (the Pistol's range). Used by the boss room limit.
     */
    BOSS_FIRING_RANGE: 6,
  },

  // Rewards
  SCRAP_REWARDS: {
    HIVE_DESTROY: 75,
    ESCORT_COMPLETE: 50,
    OBJECTIVE_COMPLETE: 25,
    MISSION_WIN: 100,
    MISSION_LOSS_CONSOLATION: 10,
    ELITE_KILL: 10,
    BOSS_KILL: 25,
    LOOT_CRATE: 25,
  },

  XP_REWARDS: {
    MISSION_WIN: 50,
    MISSION_LOSS: 10,
    SURVIVAL_BONUS: 20,
    KILL: 10,
  },

  // Mission Scaling
  MISSION_SCALING: {
    BOSS_MULTIPLIER: 3,
    ELITE_MULTIPLIER: 2,
    NORMAL_MULTIPLIER: 1,
    // voidlock-5j5ys: was 2 — combined with the hives it stretched boss
    // missions past what the wave scaling allows a 4-soldier squad to
    // survive. The hives are the boss mission's core; one recover keeps
    // the map-sweep texture.
    RECOVER_COUNT_BOSS: 1,
    RECOVER_COUNT_ELITE: 1,
    OBJECTIVE_COUNT_BOSS: 3,
    OBJECTIVE_COUNT_ELITE: 2,
    OBJECTIVE_COUNT_DEFAULT: 2,
    MAX_DATA_DISKS: 3,
    DISTANCE_EXTRACTION_FACTOR: 0.4,
    DISTANCE_HIVE_FACTOR: 0.5,
    /**
     * 1: Search & Recover places artifacts within map width + 2 walking steps
     * of extraction where it can.
     */
    SEARCH_PICKUPS_NEAR_EXTRACTION: 1,
    SEARCH_PICKUPS_WITHIN_MAP_WIDTH: 0,
  },

  // Costs
  RECRUITMENT_COST: 100,

  // Director
  DIRECTOR: {
    TURN_DURATION_MS: 10000,
    THREAT_PER_TURN: 10,
    MAX_SCALING_TURNS: 10,
    SCANNER_RADIUS: 5,
    THREAT_LOW: 30,
    THREAT_HIGH: 60,
    DIFFICULTY_EASY: 1,
    DIFFICULTY_MEDIUM: 2,
    DIFFICULTY_HARD: 5,
    CUSTOM_DIFFICULTY_HARD: 3,
    STARTING_POINTS: 20,
    SPAWN_OFFSET_RANGE: 0.4,
    SPAWN_OFFSET_BASE: 0.2,
    POINT_GROWTH_RATE: 1.0,
    WAVE_CAP: 5,
    /**
     * A custom mission's Base Wave Size and Wave Growth at which its waves are
     * the standard ones.
     */
    CUSTOM_BASE_WAVE_SIZE: 3,
    CUSTOM_WAVE_GROWTH: 1,
    /**
     * 1: a campaign mission opens with a point budget set by map width,
     * floor(base + growth * clamp(width - 6, 0, 6)), at rank 0 too. 0: the
     * budget is base + rank * growth, and none at rank 0.
     */
    STARTING_POINTS_BY_MAP_WIDTH: 1,
    /** Wave n offers ceil(n / this) points. */
    WAVE_BUDGET_DIVISOR: 2,
    /** Most points a wave may offer; -1 for no cap. */
    WAVE_POINT_CAP: 5,
    /**
     * Most points a wave may offer while every objective is complete or being
     * brought home; -1 for no limit.
     */
    SECURED_WAVE_POINT_CAP: 1,
    /** 1: no more waves once the boss hive is destroyed. */
    BOSS_HIVE_ENDS_WAVES: 1,
    EVENT_AMBUSH_OPENING_REDUCTION: 0,
    OPENING_CONTACT_MIN_STEPS: 0,
  },

  /**
   * The first mission after the tutorial (voidlock-tps6g). It takes nothing
   * from the difficulty or from the Director's wave settings, so tuning those
   * cannot make it unwinnable for a new player.
   */
  INTRO_MISSION: {
    /** Mites already on the map at the start. */
    STARTING_ENEMIES: 1,
    TURN_DURATION_MS: 10000,
    /** The turn that brings the first wave, and the turns between waves. */
    FIRST_WAVE_TURN: 6,
    WAVE_PERIOD_TURNS: 2,
    /** Mites in a wave; no wave takes the living past MAX_ALIVE. */
    WAVE_SIZE: 1,
    MAX_ALIVE: 2,
    /**
     * What a mite's bite takes here. A full-strength mite that gets into a
     * soldier's cell takes most of their health before it dies, and a lone
     * soldier then falls to the next one.
     */
    MITE_DAMAGE: 5,
  },

  // Items
  ITEMS: {
    DEFAULT_HEAL: 50,
    GRENADE_DAMAGE: 100,
    MINE_DAMAGE: 100,
    MINE_RADIUS: 1,
    SENTRY_DEFAULT_DAMAGE: 10,
    SENTRY_DEFAULT_FIRE_RATE: 500,
    SENTRY_DEFAULT_ACCURACY: 60,
    SENTRY_DEFAULT_RANGE: 6,
    /** Four Signal Leech hits, the same for every sentry. */
    SENTRY_HP: 140,
    BASE_USE_ITEM_TIME: 3000,
    BASE_PICKUP_TIME: 3000,
    BASE_COLLECT_TIME: 3000,
    BASE_EXTRACT_TIME: 5000,
    INTERACTION_RADIUS: 0.8,
    USE_ITEM_RANGE_THRESHOLD: 1.0,
  },

  // Engine
  ENGINE: {
    SPEED_NORMALIZATION_CONST: 30,
    // Floor for a soldier's derived speed: equipment and burden penalties can
    // otherwise add up to zero, which stops movement and makes timed actions
    // infinite (voidlock-8n35c).
    MIN_UNIT_SPEED: 3,
    UNIT_RADIUS: 0.3,
  },

  // Combat
  COMBAT: {
    MIN_DISTANCE: 0.1,
    MELEE_RANGE_BUFFER: 0.05,
    RANGED_RANGE_BUFFER: 0.5,
    MIN_HIT_CHANCE: 0,
    MAX_HIT_CHANCE: 1.0,
    STICKY_TARGET_SCORE_NORM: 100,
    HIT_CHANCE_NORM: 100,
  },

  // AI
  AI: {
    LOW_HP_THRESHOLD: 0.25,
    // Units refuse to start non-explicit channeling (pickup/collect/extract)
    // with a live enemy within this range — a channel pins the unit down.
    CHANNEL_THREAT_RADIUS: 3,
    ISOLATION_RADIUS: 5,
    EXPLORATION_CHECK_INTERVAL: 1000,
    EXPLORATION_SWITCH_THRESHOLD: 0.7,
    RUSH_DISTANCE_THRESHOLD: 1.5,
    RETREAT_DISTANCE_FACTOR: 0.8,
    // Ranged units (attackRange >= MELEE_KITE_MIN_RANGE) step away from
    // enemies that close within MELEE_KITE_RADIUS instead of brawling —
    // guns outrange claws (voidlock-mlv6o).
    MELEE_KITE_RADIUS: 2,
    // A soldier backs away from each enemy once. After that only contact this
    // close moves them (voidlock-r5vq0).
    BACK_OFF_AGAIN_RADIUS: 1,
    MELEE_KITE_MIN_RANGE: 4,
    // Search & Recover: free soldiers keep within this many steps of the
    // carrier they escort, and close up once they are this far behind.
    ESCORT_RADIUS: 3,
    ESCORT_FOLLOW_DISTANCE: 2,
    VIP_FLEE_DISTANCE: 5,
    VIP_FOLLOW_DISTANCE: 2,
    VIP_FLEE_SEARCH_MIN: 2,
    VIP_FLEE_SEARCH_MAX: 4,
    VIP_RESCUE_LOS_RANGE: 8,
    TARGET_LOCK_DURATION: 1000,
  },

  // Movement
  // Behaviour of the newer enemies (docs/spec/enemies.md)
  LURKER: {
    /** How close a soldier in sight must come to be pounced on. */
    SPRING_RANGE: 4,
    /** A target farther than this has escaped. */
    ESCAPE_RANGE: 7,
    MAX_WAIT_MS: 8000,
    PURSUIT_COMMIT_MS: 2000,
    LOST_SIGHT_MS: 2000,
    /** How far, in steps, an ambush cell may be. */
    SEARCH_STEPS: 12,
  },
  MARKSMAN: {
    AIM_MS: 1200,
    /** How far from every soldier a firing position has to be. */
    MIN_SEPARATION: 4,
    /** A soldier this close makes it move. */
    CROWDED_RANGE: 3,
    BLOCKED_MS: 2000,
    /** How far, in steps, a firing position may be. */
    SEARCH_STEPS: 10,
  },
  TENDER: {
    /** How far it looks for a patient. */
    SEEK_RANGE: 6,
    /** How close, and in sight, it must be to heal. */
    HEAL_RANGE: 2,
    /** Health a patient must have lost to be worth healing. */
    MIN_WOUND: 30,
    HEAL_AMOUNT: 30,
    CHANNEL_MS: 2000,
    COOLDOWN_MS: 8000,
    /** How close it keeps to the ally it follows. */
    FOLLOW_RANGE: 1.5,
  },
  BREACHER: {
    WINDUP_MS: 2000,
    /** After a door gives way, how long before it can start on another. */
    COOLDOWN_MS: 12000,
  },
  LEECH: {
    /** What a hit does to a sentry; soldiers take the archetype's damage. */
    TURRET_DAMAGE: 35,
    /** How near a sentry has to be for it to notice. */
    SEEK_RANGE: 7,
    /** This long without sight of the sentry, or without getting closer. */
    ABANDON_MS: 3000,
    IGNORE_MS: 6000,
  },
  MOVEMENT: {
    CENTER_OFFSET: 0.5,
    ARRIVAL_THRESHOLD: 0.05,
  },
} as const;

// Convenience exports
export const HIVE = GAMEPLAY_CONSTANTS.HIVE;
export const SCRAP_REWARDS = GAMEPLAY_CONSTANTS.SCRAP_REWARDS;
export const XP_REWARDS = GAMEPLAY_CONSTANTS.XP_REWARDS;
export const RECRUITMENT_COST = GAMEPLAY_CONSTANTS.RECRUITMENT_COST;
export const DIRECTOR = GAMEPLAY_CONSTANTS.DIRECTOR;
export const INTRO_MISSION = GAMEPLAY_CONSTANTS.INTRO_MISSION;
export const ITEMS = GAMEPLAY_CONSTANTS.ITEMS;
export const COMBAT = GAMEPLAY_CONSTANTS.COMBAT;
export const MOVEMENT = GAMEPLAY_CONSTANTS.MOVEMENT;
export const LURKER = GAMEPLAY_CONSTANTS.LURKER;
export const MARKSMAN = GAMEPLAY_CONSTANTS.MARKSMAN;
export const TENDER = GAMEPLAY_CONSTANTS.TENDER;
export const BREACHER = GAMEPLAY_CONSTANTS.BREACHER;
export const LEECH = GAMEPLAY_CONSTANTS.LEECH;
export const MISSION_SCALING = GAMEPLAY_CONSTANTS.MISSION_SCALING;
export const AI = GAMEPLAY_CONSTANTS.AI;
export const MIN_UNIT_SPEED = GAMEPLAY_CONSTANTS.ENGINE.MIN_UNIT_SPEED;
export const SPEED_NORMALIZATION_CONST =
  GAMEPLAY_CONSTANTS.ENGINE.SPEED_NORMALIZATION_CONST;
export const UNIT_RADIUS = GAMEPLAY_CONSTANTS.ENGINE.UNIT_RADIUS;
