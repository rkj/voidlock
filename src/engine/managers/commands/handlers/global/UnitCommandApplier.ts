import type { GameState, Command } from "@src/shared/types";
import type { IGlobalCommandHandler } from "@src/engine/managers/commands/IGlobalCommandHandler";
import type { UnitManager } from "@src/engine/managers/UnitManager";
import type { IDirector } from "@src/engine/interfaces/IDirector";
import { isOnMission } from "./isOnMission";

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
            const unitWithEmptyQueue = { ...unit, commandQueue: [] };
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
