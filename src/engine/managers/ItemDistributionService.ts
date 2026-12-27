import type {
  GameState,
  LootItem,
  Objective} from "@src/shared/types";
import {
  UnitState,
  CommandType,
} from "@src/shared/types";
import { SpatialGrid } from "@src/shared/utils/SpatialGrid";
import { getVisibleCellKeys } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { MapUtils } from "@src/shared/utils/MapUtils";
import type { VisibleItem } from "@src/engine/interfaces/AIContext";
import { canCollect } from "@src/engine/ai/behaviors/BehaviorUtils";

/**
 * Handles opportunistic pickup logic and item assignments to units.
 * Extracted from UnitManager to address SRP violation.
 */
export class ItemDistributionService {
  private itemGrid: SpatialGrid<VisibleItem> = new SpatialGrid();
  private lastLootArray?: LootItem[];
  private lastObjectivesArray?: Objective[];

  /**
   * Updates the spatial grid of items and determines item assignments for capable units.
   * @param state The current game state
   * @param claimedObjectives Map of objective IDs to unit IDs that are already pursuing them
   * @returns A map of item IDs to unit IDs representing opportunistic assignments
   */
  public updateItemAssignments(
    state: GameState,
    claimedObjectives: Map<string, string>,
  ): Map<string, string> {
    const itemAssignments = new Map<string, string>(); // itemId -> unitId

    // 1. Update the spatial grid if items have changed
    this.refreshItemGrid(state);

    // 2. Query visible items
    const allVisibleItems = this.getVisibleItems(state);

    // 3. Identify units capable of autonomous pickups
    const capableUnits = state.units.filter((u) => {
      if (
        u.hp <= 0 ||
        u.state === UnitState.Dead ||
        u.state === UnitState.Extracted
      )
        return false;

      // Only consider units that can actually perform autonomous opportunistic pickups
      if (u.archetypeId === "vip") return false;
      if (u.aiEnabled === false) return false;
      if (u.commandQueue.length > 0) return false;
      // Already collecting something
      if (u.activeCommand?.type === CommandType.PICKUP) return false;
      if (u.state === UnitState.Channeling) return false;

      return true;
    });

    // 4. Pair units with visible items, closest pair first, one item per unit:
    // a unit can only walk to one, and items held for it are closed to the
    // others (voidlock-izhj9).
    const pairs: { itemId: string; unitId: string; dist: number }[] = [];
    for (const item of allVisibleItems) {
      // Skip items that are already being pursued or channeled by others
      if (claimedObjectives.has(item.id)) continue;
      const isCollected =
        item.type === "loot" ||
        state.objectives.some(
          (o) => o.id === item.id && o.kind === "Recover",
        );

      for (const unit of capableUnits) {
        if (isCollected && !canCollect(unit, item.id, state)) continue;
        pairs.push({
          itemId: item.id,
          unitId: unit.id,
          dist: MathUtils.getDistance(unit.pos, item.pos),
        });
      }
    }

    // The sort is stable, so ties keep item and squad order
    pairs.sort((a, b) => a.dist - b.dist);

    const busyUnits = new Set<string>();
    for (const { itemId, unitId } of pairs) {
      if (itemAssignments.has(itemId) || busyUnits.has(unitId)) continue;
      itemAssignments.set(itemId, unitId);
      busyUnits.add(unitId);
    }

    return itemAssignments;
  }

  /**
   * Returns the internal item grid for AI context.
   */
  public getItemGrid(): SpatialGrid<VisibleItem> {
    return this.itemGrid;
  }

  /**
   * Refreshes the spatial grid of loot and objectives if they have changed.
   */
  private refreshItemGrid(state: GameState): void {
    if (
      this.lastLootArray !== state.loot ||
      this.lastObjectivesArray !== state.objectives
    ) {
      this.itemGrid.clear();
      if (state.loot) {
        for (const l of state.loot) {
          this.itemGrid.insert(l.pos, {
            id: l.id,
            pos: l.pos,
            mustBeInLOS: true,
            type: "loot",
          });
        }
      }

      if (state.objectives) {
        for (const o of state.objectives) {
          this.insertObjectiveIntoGrid(o, state.enemies);
        }
      }
      this.lastLootArray = state.loot;
      this.lastObjectivesArray = state.objectives;
    }
  }

  /**
   * Retrieves all items visible to the squad (either via LOS or marked as always visible).
   */
  private getVisibleItems(state: GameState): VisibleItem[] {
    // Query items in visible cells
    const visibleItemsFromGrid = this.itemGrid.queryByKeys(
      getVisibleCellKeys(state),
    );

    // Include objectives that are marked as visible even if not in a currently visible cell
    const alwaysVisibleObjectives = (state.objectives || [])
      .filter(
        (o) =>
          o.visible &&
          o.state === "Pending" &&
          (o.kind === "Recover" || o.kind === "Escort" || o.kind === "Kill"),
      )
      .map((o): VisibleItem | null => {
        const pos = MapUtils.resolveObjectivePosition(o, state.enemies);
        if (!pos) return null;
        return {
          id: o.id,
          pos,
          mustBeInLOS: o.kind === "Recover",
          visible: o.visible,
          type: "objective",
        };
      })
      .filter((o): o is VisibleItem => o !== null);

    // Merge and deduplicate by ID
    const allVisibleItemsMap = new Map<string, VisibleItem>();
    for (const item of visibleItemsFromGrid) {
      allVisibleItemsMap.set(item.id, item);
    }
    for (const item of alwaysVisibleObjectives) {
      allVisibleItemsMap.set(item.id, item);
    }

    return Array.from(allVisibleItemsMap.values());
  }

  private insertObjectiveIntoGrid(o: Objective, enemies: GameState["enemies"]): void {
    const isTracked =
      o.state === "Pending" &&
      (o.kind === "Recover" || o.kind === "Escort" || o.kind === "Kill");
    if (!isTracked) return;

    const pos = MapUtils.resolveObjectivePosition(o, enemies);
    if (!pos) return;

    this.itemGrid.insert(pos, {
      id: o.id,
      pos,
      mustBeInLOS: o.kind === "Recover",
      visible: o.visible,
      type: "objective",
    });
  }
}
