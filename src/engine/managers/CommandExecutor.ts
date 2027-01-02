import type {
  Unit,
  Command,
  GameState} from "@src/shared/types";
import {
  CommandType
} from "@src/shared/types";
import type { Pathfinder } from "@src/engine/Pathfinder";
import { releaseHoldFire } from "@src/engine/ai/holdFire";
import type { IDirector } from "@src/engine/interfaces/IDirector";
import { UnitCommandRegistry } from "./commands/UnitCommandRegistry";
import { MoveToHandler } from "./commands/handlers/MoveToHandler";
import { EscortUnitHandler } from "./commands/handlers/EscortUnitHandler";
import { OverwatchPointHandler } from "./commands/handlers/OverwatchPointHandler";
import { ExploreHandler } from "./commands/handlers/ExploreHandler";
import { SetEngagementHandler } from "./commands/handlers/SetEngagementHandler";
import { StopHandler } from "./commands/handlers/StopHandler";
import { ResumeAiHandler } from "./commands/handlers/ResumeAiHandler";
import { PickupHandler } from "./commands/handlers/PickupHandler";
import { ExtractHandler } from "./commands/handlers/ExtractHandler";
import { UseItemHandler } from "./commands/handlers/UseItemHandler";

export interface ExecuteCommandParams {
  unit: Unit;
  cmd: Command;
  state: GameState;
  isManual?: boolean;
  director?: IDirector;
}

// Finite manual actions: once they complete, control returns to the AI
// (if it was enabled when the order was given). Deliberate holds
// (STOP, OVERWATCH_POINT, ESCORT_UNIT, EXTRACT) are intentionally absent —
// they represent a standing order the AI must not override.
const AUTO_RESUME_COMMAND_TYPES = new Set<CommandType>([
  CommandType.MOVE_TO,
  CommandType.OPEN_DOOR,
  CommandType.LOCK_DOOR,
  CommandType.PICKUP,
  CommandType.USE_ITEM,
]);

// Pure policy changes: they configure the unit and must not seize manual
// control of it.
const POLICY_COMMAND_TYPES = new Set<CommandType>([
  CommandType.SET_ENGAGEMENT,
]);

export class CommandExecutor {
  private registry: UnitCommandRegistry;

  constructor(pathfinder: Pathfinder) {
    this.registry = new UnitCommandRegistry();
    this.registry.register(new MoveToHandler(pathfinder));
    this.registry.register(new EscortUnitHandler());
    this.registry.register(new OverwatchPointHandler());
    this.registry.register(new ExploreHandler());
    this.registry.register(new SetEngagementHandler());
    this.registry.register(new StopHandler());
    this.registry.register(new ResumeAiHandler());
    this.registry.register(new PickupHandler());
    this.registry.register(new ExtractHandler());
    this.registry.register(new UseItemHandler());
  }

  public executeCommand({
    unit,
    cmd,
    state,
    isManual = true,
    director,
  }: ExecuteCommandParams): Unit {
    // A policy change leaves the order under way and its plan alone
    // (voidlock-u4t8i)
    const isPolicy = POLICY_COMMAND_TYPES.has(cmd.type);
    const currentUnit: Unit = isPolicy
      ? { ...unit }
      : { ...unit, activeCommand: cmd };

    if (isManual && !isPolicy) {
      currentUnit.activePlan = undefined;
      currentUnit.explorationTarget = undefined;
      // Orders can arrive while the simulation is paused.
      delete currentUnit.extractionBlockedByThreat;
      // The AI held fire to get away; its walk is over (voidlock-fxg8l)
      Object.assign(currentUnit, releaseHoldFire(currentUnit));
    }

    if (
      isManual &&
      cmd.type !== CommandType.EXPLORE &&
      cmd.type !== CommandType.RESUME_AI &&
      !isPolicy
    ) {
      // Finite manual actions hand control back to the AI once they finish
      // (via a queued RESUME_AI). Without this, a single manual order left
      // the unit permanently non-autonomous: it would stand on objectives
      // without collecting them and never auto-extract (voidlock-z943w).
      if (currentUnit.aiEnabled && AUTO_RESUME_COMMAND_TYPES.has(cmd.type)) {
        currentUnit.commandQueue = currentUnit.commandQueue.concat({
          type: CommandType.RESUME_AI,
          unitIds: [currentUnit.id],
        });
      }
      currentUnit.aiEnabled = false;
    }

    const result = this.registry.execute({
      unit: currentUnit,
      cmd,
      state,
      isManual,
      director,
    });

    // The item of a UseItem channel is named by its order. An order that
    // leaves the channel running leaves that order in place too, so the item
    // is still used (voidlock-rmyj9).
    if (
      unit.channeling?.action === "UseItem" &&
      result.channeling === unit.channeling
    ) {
      return { ...result, activeCommand: unit.activeCommand };
    }

    return result;
  }
}
