import type { Vector2 } from "./geometry";
import type { LootItem, Mine, Turret } from "./items";
import type { MapDefinition, Objective, MapGeneratorType } from "./map";
import type { Command, Enemy, SquadConfig, Unit, UnitStyle } from "./units";
import type {
  CampaignNodeType,
  MissionTuning,
} from "@src/shared/campaign_types";

export enum EngineMode {
  Simulation = "Simulation",
  Replay = "Replay",
}

export type CommandLogEntry = {
  tick: number;
  command: Command;
};

export type RecordedCommand = {
  t: number;
  cmd: Command;
};

export type ReplayData = {
  seed: number;
  /** Absent in replays recorded before the seed was scrambled (version 1). */
  prngVersion?: number;
  missionType: MissionType;
  map: MapDefinition;
  squadConfig: SquadConfig;
  commands: RecordedCommand[];
  snapshots?: GameState[];
  // Mission Scaling Parameters (ADR 0032)
  nodeType?: CampaignNodeType;
  campaignNodeId?: string;
  missionDepth?: number;
  /** Zero-based Director roster rank for custom missions (0 = Sector 1, 6 = Sector 7). */
  enemyRosterRank?: number;
  baseEnemyCount?: number;
  enemyGrowthPerMission?: number;
  tuning?: MissionTuning;
  startingPoints?: number;
  startingThreatLevel?: number;
  // Mission configuration (ADR 0046)
  skipDeployment?: boolean;
  allowTacticalPause?: boolean;
  bonusLootCount?: number;
  agentControlEnabled?: boolean;
  unitStyle?: UnitStyle;
  themeId?: string;
};

export type GameStatus = "Deployment" | "Playing" | "Won" | "Lost" | "Error";

export type AttackEvent = {
  attackerId: string;
  attackerPos: Vector2;
  targetId: string;
  targetPos: Vector2;
  time: number;
};

export type SimulationSettings = {
  mode: EngineMode;
  debugOverlayEnabled: boolean;
  debugSnapshots: boolean;
  debugSnapshotInterval?: number;
  losOverlayEnabled: boolean;
  timeScale: number;
  targetTimeScale: number;
  isPaused: boolean;
  isSlowMotion: boolean;
  allowTacticalPause: boolean;
  sessionId?: string;
};

export type MissionStats = {
  threatLevel: number;
  aliensKilled: number;
  elitesKilled: number;
  scrapGained: number;
  casualties: number;
  prologueRescues?: number;
};

export const MissionType = {
  Default: "Default",
  ExtractArtifacts: "ExtractArtifacts",
  DestroyHive: "DestroyHive",
  EscortVIP: "EscortVIP",
  RecoverIntel: "RecoverIntel",
  Prologue: "Prologue",
} as const;
export type MissionType = (typeof MissionType)[keyof typeof MissionType];

export type GameState = {
  t: number;
  seed: number;
  missionType: MissionType;
  nodeType?: CampaignNodeType;
  campaignNodeId?: string;
  map: MapDefinition;
  units: Unit[];
  enemies: Enemy[];
  /**
   * Authoritative visibility bitset, one byte per cell (y * map.width + x):
   * bit 0 = currently visible, bit 1 = discovered. Read/write via
   * shared/VisibilityUtils; string-key views are derived, never stored.
   */
  gridState: Uint8Array;
  rngState?: number;
  directorState?: {
    turn: number;
    timeInCurrentTurn: number;
    enemyIdCounter: number;
  };
  objectives: Objective[];
  stats: MissionStats;
  status: GameStatus;
  settings: SimulationSettings;
  commandLog?: CommandLogEntry[];
  squadInventory: { [itemId: string]: number };
  loot: LootItem[];
  attackEvents?: AttackEvent[];
  mines: Mine[];
  turrets: Turret[];
  snapshots?: GameState[];
  entityIdCounter?: number;
};

export interface CoreEngineConfig {
  map: MapDefinition;
  seed: number;
  prngVersion?: number;
  width?: number;
  height?: number;
  spawnPointCount?: number;
  bonusLootCount?: number;
  fogOfWarEnabled?: boolean;
  debugOverlayEnabled?: boolean;
  debugSnapshots?: boolean;
  debugSnapshotInterval?: number;
  agentControlEnabled?: boolean;
  unitStyle?: UnitStyle;
  themeId?: string;
  squadConfig: SquadConfig;
  missionType?: MissionType;
  nodeType?: CampaignNodeType;
  losOverlayEnabled?: boolean;
  startingThreatLevel?: number;
  baseEnemyCount?: number;
  enemyGrowthPerMission?: number;
  tuning?: MissionTuning;
  missionDepth?: number;
  /** Zero-based Director roster rank for custom missions (0 = Sector 1, 6 = Sector 7). */
  enemyRosterRank?: number;
  startingPoints?: number;
  initialTimeScale?: number;
  startPaused?: boolean;
  allowTacticalPause?: boolean;
  mode?: EngineMode;
  initialCommandLog?: CommandLogEntry[];
  initialSnapshots?: GameState[];
  targetTick?: number;
  targetTimeScale?: number;
  campaignNodeId?: string;
  skipDeployment?: boolean;
  sessionId?: string;
}

export interface GameClientConfig extends Omit<CoreEngineConfig, "map" | "initialCommandLog"> {
  mapGeneratorType: MapGeneratorType;
  map?: MapDefinition; // Renamed from mapData for consistency
  commandLog?: CommandLogEntry[];
}

// --- Protocol ---

export type WorkerMessage =
  | {
      type: "INIT";
      payload: CoreEngineConfig;
    }
  | { type: "COMMAND"; payload: Command }
  | { type: "QUERY_STATE" }
  | { type: "SET_TARGET_TIME_SCALE"; payload: number }
  | { type: "SET_PAUSED"; payload: boolean }
  | { type: "STOP" };

export type EventPayload =
  | { type: "SOUND"; soundId: string; position: Vector2 }
  | {
      type: "COMBAT_LOG";
      message: string;
      severity: "info" | "warning" | "error";
    }
  | { type: "NOTIFICATION"; text: string }
  | { type: "STATE_CHANGE"; oldState: string; newState: string };

export type MainMessage =
  | { type: "STATE_UPDATE"; payload: GameState }
  | { type: "EVENT"; payload: EventPayload };

export type OverlayOption = {
  key: string;
  label: string;
  pos: Vector2;
  id?: string;
  renderOnBoard?: boolean;
};

export interface ThemeConfig {
  id: string;
  name: string;
  colors: Record<string, string>;
}
