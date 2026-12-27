import type {
  GameState,
  UseItemCommand} from "@src/shared/types";
import {
  CommandType,
  ItemLibrary,
} from "@src/shared/types";
import type { IGlobalCommandHandler } from "@src/engine/managers/commands/IGlobalCommandHandler";
import type { IDirector } from "@src/engine/interfaces/IDirector";
import type { UnitManager } from "@src/engine/managers/UnitManager";
import { isOnMission } from "./isOnMission";
import { dropQueuedOrders } from "./dropQueuedOrders";

export class GlobalUseItemHandler implements IGlobalCommandHandler<UseItemCommand> {
  public readonly type = CommandType.USE_ITEM;

  constructor(
    private director: IDirector,
    private unitManager: UnitManager,
  ) {}

  public handle(state: GameState, useItemCmd: UseItemCommand): void {
    const item = ItemLibrary[useItemCmd.itemId];
    const isGlobal =
      item &&
      (item.action === "Heal" ||
        item.action === "Grenade" ||
        item.action === "Scanner");

    if (isGlobal && useItemCmd.unitIds.length === 0) {
      const count = state.squadInventory[useItemCmd.itemId] || 0;
      if (count > 0) {
        state.squadInventory[useItemCmd.itemId] = count - 1;
        this.director.handleUseItem(state, useItemCmd);
      }
      return;
    }

    const count = state.squadInventory[useItemCmd.itemId] || 0;
    if (count > 0) {
      state.units = state.units.map((unit) => {
        if (useItemCmd.unitIds.includes(unit.id) && isOnMission(unit)) {
          if (useItemCmd.queue) {
            return { ...unit, commandQueue: unit.commandQueue.concat(useItemCmd) };
          } 
            const unitWithEmptyQueue = dropQueuedOrders(unit);
            return this.unitManager.executeCommand({
              unit: unitWithEmptyQueue,
              cmd: useItemCmd,
              state,
              isManual: true,
              director: this.director,
            });
          
        }
        return unit;
      });
    }
  }
}
