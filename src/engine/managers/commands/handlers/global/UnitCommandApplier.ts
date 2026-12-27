import type { GameState, Command } from "@src/shared/types";
import { CommandType } from "@src/shared/types";
import type { IGlobalCommandHandler } from "@src/engine/managers/commands/IGlobalCommandHandler";
import type { UnitManager } from "@src/engine/managers/UnitManager";
import type { IDirector } from "@src/engine/interfaces/IDirector";
import { isOnMission } from "./isOnMission";
import { dropQueuedOrders } from "./dropQueuedOrders";

export class UnitCommandApplier implements IGlobalCommandHandler<Command> {
  constructor(
    public type: Command["type"],
    private unitManager: UnitManager,
    private director: IDirector,
  ) {}

  public handle(state: GameState, cmd: Command): void {
    if ("unitIds" in cmd) {
      state.units = state.units.map((unit) => {
        if (cmd.unitIds.includes(unit.id) && isOnMission(unit)) {
          if (cmd.queue) {
            return { ...unit, commandQueue: unit.commandQueue.concat(cmd) };
          } 
            // A new order replaces the queued ones; a policy change is no order
            const unitWithEmptyQueue =
              cmd.type === CommandType.SET_ENGAGEMENT
                ? unit
                : dropQueuedOrders(unit);
            return this.unitManager.executeCommand({
              unit: unitWithEmptyQueue,
              cmd,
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
