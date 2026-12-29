import type {
  GameState,
  Unit} from "@src/shared/types";
import {
  UnitState,
  CommandType,
} from "@src/shared/types";
import type { CommandExecutor } from "./CommandExecutor";
import type { StatsManager } from "./StatsManager";
import type { LootManager } from "./LootManager";
import { MathUtils } from "@src/shared/utils/MathUtils";
import type { IDirector } from "@src/engine/interfaces/IDirector";

export interface ProcessChannelingParams {
  unit: Unit;
  state: GameState;
  dt: number;
  lootManager: LootManager;
  director?: IDirector;
}

/**
 * Handles unit state transitions, command queue processing, and channeling state.
 * Extracted from UnitManager to address SRP violation.
 */
export class UnitStateManager {
  constructor(
    private commandExecutor: CommandExecutor,
    private statsManager: StatsManager,
  ) {}

  /**
   * Processes the next command in the unit's queue if it's currently idle.
   */
  public processCommandQueue(
    unit: Unit,
    state: GameState,
    director?: IDirector,
  ): Unit {
    if (
      unit.state === UnitState.Idle &&
      (!unit.activeCommand || unit.activeCommand.type === CommandType.EXPLORE) &&
      unit.commandQueue.length > 0
    ) {
      const nextCmd = unit.commandQueue[0];
      const nextQueue = unit.commandQueue.slice(1);
      let updatedUnit = { ...unit, commandQueue: nextQueue };
      if (nextCmd) {
        updatedUnit = this.commandExecutor.executeCommand({
          unit: updatedUnit,
          cmd: nextCmd,
          state,
          isManual: true,
          director,
        });
      }
      return updatedUnit;
    }
    return unit;
  }

  /**
   * Handles timed actions (channeling) for a unit.
   */
  public processChanneling({
    unit,
    state,
    dt,
    lootManager,
    director,
  }: ProcessChannelingParams): Unit {
    if (unit.state !== UnitState.Channeling || !unit.channeling) {
      return unit;
    }

    const channeling = { ...unit.channeling };

    // 1. Validate target still exists
    if (channeling.targetId) {
      const targetId = channeling.targetId;
      const isLoot = state.loot?.some((l) => l.id === targetId);
      const isPendingObjective = state.objectives?.some(
        // Without a cell another unit already carries it
        (o) => o.id === targetId && o.state === "Pending" && !!o.targetCell,
      );

      if (!isLoot && !isPendingObjective) {
        return {
          ...unit,
          state: UnitState.Idle,
          channeling: undefined,
        };
      }
    }

    if (channeling.action === "Extract" && unit.archetypeId === "vip") {
      const exit = state.map.extraction;
      if (!exit || !MathUtils.sameCellPosition(unit.pos, exit)) {
        return { ...unit, state: UnitState.Idle, channeling: undefined };
      }
    }

    // 2. Progress channeling time
    channeling.remaining -= dt;

    // 3. Handle completion
    if (channeling.remaining <= 0) {
      return this.handleChannelingCompletion(
        { ...unit, channeling },
        state,
        lootManager,
        director,
      );
    }

    return { ...unit, channeling };
  }

  /**
   * Handles the logic for when a channeling action completes.
   */
  private handleChannelingCompletion(
    unit: Unit,
    state: GameState,
    lootManager: LootManager,
    director?: IDirector,
  ): Unit {
    if (!unit.channeling) {
      return unit;
    }
    const { action } = unit.channeling;

    if (action === "Extract") {
      const waitsForVip =
        unit.archetypeId !== "vip" &&
        unit.activeCommand?.type !== CommandType.EXTRACT &&
        state.units.some(
          (u) =>
            u.archetypeId === "vip" &&
            !u.awaitingRescue &&
            u.hp > 0 &&
            u.state !== UnitState.Dead &&
            u.state !== UnitState.Extracted,
        );
      if (waitsForVip) {
        // Keep the soldier at the zone, where they can still defend the VIP.
        return { ...unit, channeling: { ...unit.channeling, remaining: 0 } };
      }
      return this.completeExtract(unit, state);
    }
    if (action === "Collect") return this.completeCollect(unit, state);
    if (action === "Pickup") return this.completePickup(unit, state, lootManager);
    if (action === "UseItem") return this.completeUseItem(unit, state, director);

    return {
      ...unit,
      state: UnitState.Idle,
      channeling: undefined,
    };
  }

  private completeExtract(unit: Unit, state: GameState): Unit {
    if (unit.carriedObjectiveId) {
      const objectiveId = unit.carriedObjectiveId;
      state.objectives = state.objectives.map((o) =>
        o.id === objectiveId ? { ...o, state: "Completed" as const } : o,
      );
    }
    return {
      ...unit,
      state: UnitState.Extracted,
      channeling: undefined,
      activeCommand: undefined,
    };
  }

  private completeCollect(unit: Unit, state: GameState): Unit {
    let currentUnit = unit;
    const targetId = unit.channeling?.targetId;

    if (targetId) {
      const obj = state.objectives.find((o) => o.id === targetId);
      if (obj) {
        if (obj.carryRequired) {
          currentUnit = this.takeObjective(currentUnit, state, obj.id);
        } else {
          state.objectives = state.objectives.map((o) =>
            o.id === targetId ? { ...o, state: "Completed" as const } : o,
          );
        }
      }
    }

    return {
      ...currentUnit,
      state: UnitState.Idle,
      channeling: undefined,
    };
  }

  private completePickup(unit: Unit, state: GameState, lootManager: LootManager): Unit {
    let currentUnit = unit;
    const targetId = unit.channeling?.targetId;

    if (!targetId) {
      return { ...currentUnit, state: UnitState.Idle, channeling: undefined };
    }

    const loot = state.loot?.find((l) => l.id === targetId);
    const objective = state.objectives?.find((o) => o.id === targetId);

    if (loot) {
      currentUnit = this.applyLootPickup(currentUnit, state, loot, lootManager);
    } else if (objective) {
      currentUnit = this.takeObjective(currentUnit, state, objective.id);
    }

    return {
      ...currentUnit,
      state: UnitState.Idle,
      channeling: undefined,
    };
  }

  private applyLootPickup(
    unit: Unit,
    state: GameState,
    loot: { id: string; itemId: string },
    lootManager: LootManager,
  ): Unit {
    const itemId = loot.itemId;
    if (itemId !== "scrap_crate") {
      state.squadInventory[itemId] = (state.squadInventory[itemId] || 0) + 1;
    }
    lootManager.awardScrap(state, itemId);
    lootManager.removeLoot(state, loot.id);
    return unit;
  }

  /**
   * Moves an objective from the floor to the unit. A carried objective has no
   * cell, so it is in exactly one place.
   */
  private takeObjective(unit: Unit, state: GameState, objectiveId: string): Unit {
    state.objectives = state.objectives.map((o) =>
      o.id === objectiveId ? { ...o, targetCell: undefined } : o,
    );
    return this.statsManager.recalculateStats({
      ...unit,
      carriedObjectiveId: objectiveId,
    });
  }

  private completeUseItem(
    unit: Unit,
    state: GameState,
    director?: IDirector,
  ): Unit {
    let currentUnit = unit;

    if (currentUnit.activeCommand?.type === CommandType.USE_ITEM) {
      const cmd = currentUnit.activeCommand;
      const count = state.squadInventory[cmd.itemId] || 0;
      if (count > 0) {
        state.squadInventory[cmd.itemId] = count - 1;
        if (director) {
          director.handleUseItem(state, cmd);
          // Sync back hp in case of self-heal (director mutates state.units)
          const mutated = state.units.find((u) => u.id === currentUnit.id);
          if (mutated) {
            currentUnit = { ...currentUnit, hp: mutated.hp };
          }
        }
      }
    }

    return {
      ...currentUnit,
      state: UnitState.Idle,
      channeling: undefined,
      activeCommand: undefined,
    };
  }
}
