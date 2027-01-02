import type {
  GameState,
  Unit,
  Door} from "@src/shared/types";
import {
  UnitState
} from "@src/shared/types";
import type { GameGrid } from "@src/engine/GameGrid";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { VipAI } from "@src/engine/ai/VipAI";
import type { PRNG } from "@src/shared/PRNG";
import type { Behavior } from "@src/engine/ai/behaviors/Behavior";
import { VipBehavior } from "@src/engine/ai/behaviors/VipBehavior";
import { SafetyBehavior } from "@src/engine/ai/behaviors/SafetyBehavior";
import { MedkitBehavior } from "@src/engine/ai/behaviors/MedkitBehavior";
import { InteractionBehavior } from "@src/engine/ai/behaviors/InteractionBehavior";
import { CarryGroupBehavior } from "@src/engine/ai/behaviors/CarryGroupBehavior";
import { WoundedBehavior } from "@src/engine/ai/behaviors/WoundedBehavior";
import { CombatBehavior } from "@src/engine/ai/behaviors/CombatBehavior";
import { ObjectiveBehavior } from "@src/engine/ai/behaviors/ObjectiveBehavior";
import { ExplorationBehavior } from "@src/engine/ai/behaviors/ExplorationBehavior";
import { isCellDiscovered } from "@src/shared/VisibilityUtils";
import type { IDirector } from "@src/engine/interfaces/IDirector";
import type { AIContext } from "@src/engine/interfaces/AIContext";
import { Logger } from "@src/shared/Logger";

export interface UnitAIProcessParams {
  unit: Unit;
  state: GameState;
  dt: number;
  doors: Map<string, Door>;
  prng: PRNG;
  context: AIContext;
  director?: IDirector;
}

export class UnitAI {
  private behaviors: Behavior<AIContext>[] = [];
  private vipBehavior: VipBehavior;

  constructor(gameGrid: GameGrid, los: LineOfSight) {
    const vipAi = new VipAI(gameGrid);
    this.vipBehavior = new VipBehavior(vipAi, los);

    // Ordered by priority
    this.behaviors = [
      new SafetyBehavior(gameGrid, los),
      new MedkitBehavior(),
      new InteractionBehavior(gameGrid),
      new CarryGroupBehavior(gameGrid, los),
      new WoundedBehavior(gameGrid),
      new CombatBehavior(gameGrid),
      new ObjectiveBehavior(gameGrid),
      new ExplorationBehavior(gameGrid),
    ];

    // Enforce AI behavior priorities with an explicit priority assertion
    for (let i = 0; i < this.behaviors.length - 1; i++) {
      if (this.behaviors[i].priority >= this.behaviors[i + 1].priority) {
        throw new Error(
          `AI behavior priority contract violation: ${this.behaviors[i].name} (priority ${this.behaviors[i].priority}) cannot precede ${this.behaviors[i + 1].name} (priority ${this.behaviors[i + 1].priority})`
        );
      }
    }
  }

  public process(params: UnitAIProcessParams): Unit {
    const { unit, state, dt, doors, prng, context, director } = params;

    if (unit.state === UnitState.Extracted || unit.state === UnitState.Dead)
      return unit;

    let currentUnit = { ...unit };
    // Interaction renews the warning only if this decision still applies.
    delete currentUnit.extractionBlockedByThreat;

    // 1. VIP Specific AI
    const vipResult = this.vipBehavior.evaluate({
      unit: currentUnit,
      state,
      dt,
      doors,
      prng,
      context,
      director,
    });
    currentUnit = vipResult.unit;
    if (vipResult.handled && !currentUnit.aiEnabled) return currentUnit;

    if (currentUnit.state === UnitState.Channeling) return currentUnit;

    // 2. Exploration target cleanup (Pre-processing)
    currentUnit = this.cleanupExplorationTarget(currentUnit, state);

    // 3. Sequential behavior evaluation
    for (let i = 0; i < this.behaviors.length; i++) {
      const behavior = this.behaviors[i];
      const { priority } = behavior;

      // Plan Commitment Guard (ADR 0056)
      // Allow the behavior to run if it matches the activePlan behavior (ownership)
      if (
        currentUnit.activePlan &&
        state.t < currentUnit.activePlan.committedUntil &&
        priority >= currentUnit.activePlan.priority &&
        !behavior.ownsPlan(currentUnit.activePlan)
      ) {
        continue;
      }

      const result = behavior.evaluate({
        unit: currentUnit,
        state,
        dt,
        doors,
        prng,
        context,
        director,
      });
      if (result.handled) {
        Logger.debug(
          `UnitAI: unit ${currentUnit.id} handled by ${behavior.name}`,
        );
      }
      currentUnit = result.unit;
      if (result.handled) break;
    }

    return currentUnit;
  }

  private cleanupExplorationTarget(unit: Unit, state: GameState): Unit {
    if (!unit.explorationTarget) return unit;

    if (
      !isCellDiscovered(
        state,
        Math.floor(unit.explorationTarget.x),
        Math.floor(unit.explorationTarget.y),
      )
    ) {
      return unit;
    }

    let updated = { ...unit, explorationTarget: undefined };
    if (updated.state === UnitState.Moving || updated.state === UnitState.WaitingForDoor) {
      updated = {
        ...updated,
        path: undefined,
        targetPos: undefined,
        state: UnitState.Idle,
        activeCommand: undefined,
      };
    }
    return updated;
  }
}
