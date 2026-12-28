import type { Vector2 } from "./geometry";

export const CellType = {
  Void: "Void",
  Floor: "Floor",
} as const;
export type CellType = (typeof CellType)[keyof typeof CellType];

export const BoundaryType = {
  Open: "Open",
  Wall: "Wall",
  Door: "Door",
} as const;
export type BoundaryType = (typeof BoundaryType)[keyof typeof BoundaryType];

export type BoundaryDefinition = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  type: BoundaryType;
  doorId?: string;
};

export type Cell = {
  x: number;
  y: number;
  type: CellType;
  roomId?: string;
};

export type Door = {
  id: string;
  segment: Vector2[]; // Cells adjacent to the door's barrier segment
  orientation: "Horizontal" | "Vertical";
  state: "Open" | "Closed" | "Locked" | "Destroyed";
  hp: number;
  maxHp: number;
  openDuration: number; // in seconds
  openTimer?: number; // Countdown for state change (ms)
  targetState?: "Open" | "Closed" | "Locked"; // State door is transitioning to
  /**
   * A Breacher's windup against this door. Only in the state handed to the
   * client, and only for a door the player can see.
   */
  breach?: { startedAt: number; completesAt: number };
};

export const MapGeneratorType = {
  Procedural: "Procedural",
  Static: "Static",
  TreeShip: "TreeShip",
  DenseShip: "DenseShip",
} as const;
export type MapGeneratorType = (typeof MapGeneratorType)[keyof typeof MapGeneratorType];

export interface MapGenerationConfig {
  seed: number;
  width: number;
  height: number;
  type: MapGeneratorType;
  spawnPointCount?: number; // Optional, defaults to 1
  bonusLootCount?: number; // Optional, defaults to 0
  prngVersion?: number; // Optional, defaults to the current PRNG_VERSION
}

import { MapDefinitionSchema } from "@src/shared/schemas/map";
import { z } from "zod";

export type MapDefinition = z.infer<typeof MapDefinitionSchema>;

export type SpawnPoint = {
  id: string;
  pos: Vector2;
  radius: number;
};

export interface BaseObjectiveDefinition {
  id: string;
  kind: "Recover" | "Kill" | "Escort";
  targetCell?: Vector2;
  targetEnemyId?: string;
  carryRequired?: boolean;
}

export interface RecoverObjective extends BaseObjectiveDefinition {
  kind: "Recover";
  targetCell: Vector2;
}

export interface KillObjective extends BaseObjectiveDefinition {
  kind: "Kill";
  targetEnemyId: string;
}

export interface EscortObjective extends BaseObjectiveDefinition {
  kind: "Escort";
}

export type ObjectiveDefinition = RecoverObjective | KillObjective | EscortObjective;

export type ObjectiveState = "Pending" | "Completed" | "Failed";

/** At run time a Recover objective has no cell while a unit carries it. */
export type Objective = (
  | (Omit<RecoverObjective, "targetCell"> & { targetCell?: Vector2 })
  | KillObjective
  | EscortObjective
) & {
  state: ObjectiveState;
  visible?: boolean;
  scrapRewarded?: boolean;
  xpRewarded?: boolean;
};

export interface CanMoveParams {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  doors?: Map<string, Door>;
  allowClosedDoors?: boolean;
  canUnlock?: boolean;
}

export interface Grid {
  width: number;
  height: number;
  isWalkable(x: number, y: number): boolean;
  // Check if movement between adjacent cells is allowed (no wall)
  canMove(params: CanMoveParams): boolean;
}

export interface IMapValidationResult {
  isValid: boolean;
  issues: string[];
}

export type Direction = "n" | "e" | "s" | "w";

export type TileCellDefinition = {
  x: number;
  y: number;
  openEdges: Direction[];
};

export type TileDoorSocket = {
  x: number;
  y: number;
  edge: Direction;
};

export type TileDefinition = {
  id: string;
  width: number;
  height: number;
  cells: TileCellDefinition[];
  doorSockets?: TileDoorSocket[];
};

export type TileReference = {
  tileId: string;
  x: number;
  y: number;
  rotation: 0 | 90 | 180 | 270;
};

export type TileAssembly = {
  tiles: TileReference[];
  tileDoors?: { tileIndex: number; socketIndex: number; id: string }[];
  doors?: {
    tileIndex: number;
    cellIndex: number;
    edge: Direction;
    id: string;
  }[];
  globalDoors?: {
    cell: Vector2;
    orientation: "Horizontal" | "Vertical";
    id: string;
  }[];
  globalSpawnPoints?: { cell: Vector2; id: string }[];
  globalSquadSpawn?: { cell: Vector2 };
  globalExtraction?: { cell: Vector2 };
  globalObjectives?: { kind: "Recover" | "Kill"; cell: Vector2; id: string }[];
};
