import type {
  GameState,
  Unit,
  Command,
  Vector2,
} from "../../shared/types";
import type { IDirector } from "./IDirector";
import type { SpatialGrid } from "../../shared/utils/SpatialGrid";

export interface VisibleItem {
  id: string;
  pos: Vector2;
  mustBeInLOS: boolean;
  visible?: boolean;
  type: "loot" | "objective";
}

export interface BehaviorContext {
  agentControlEnabled: boolean;
  totalFloorCells: number;
  isMapFullyDiscovered: boolean;
  claimedObjectives: Map<string, string>; // objectiveId -> unitId
  executeCommand: (params: {
    unit: Unit;
    cmd: Command;
    state: GameState;
    isManual: boolean;
    director?: IDirector;
  }) => Unit;
}

export interface ObjectiveContext {
  itemAssignments: Map<string, string>;
  itemGrid?: SpatialGrid<VisibleItem>;
}

export interface ExplorationContext {
  gridState?: Uint8Array;
  explorationClaims: Map<string, Vector2>; // unitId -> targetCell
}

export interface AIContext extends BehaviorContext, ObjectiveContext, ExplorationContext {}
