import {
  UnitState,
  CommandType,
  MissionType
} from "@src/shared/types";
import type { Unit, GameState, AIPlan } from "@src/shared/types";
import type { BehaviorContext } from "@src/engine/interfaces/AIContext";
import { isCellVisible } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import type { Behavior, BehaviorEvalParams, BehaviorResult } from "./Behavior";
import { SPEED_NORMALIZATION_CONST, ITEMS, AI } from "@src/engine/config/GameConstants";
import { Logger } from "@src/shared/Logger";
import type { GameGrid } from "@src/engine/GameGrid";
import { mayFetch } from "@src/engine/ai/carryDuty";
import { allObjectivesReady, canCollect } from "./BehaviorUtils";

function calcChannelDuration(unit: Unit, baseTime: number): number {
  return baseTime * (SPEED_NORMALIZATION_CONST / unit.stats.speed);
}

function startChanneling(
  unit: Unit,
  action: "Pickup" | "Collect" | "Extract",
  duration: number,
  targetId?: string,
): Unit {
  return {
    ...unit,
    state: UnitState.Channeling,
    channeling: {
      action,
      remaining: duration,
      totalDuration: duration,
      targetId,
    },
    path: undefined,
    targetPos: undefined,
    activeCommand: undefined,
  };
}

function handleLootInteraction(unit: Unit, state: GameState): BehaviorResult | null {
  if (!state.loot) return null;

  const cmd = unit.activeCommand;
  if (cmd?.type !== CommandType.PICKUP) return null;

  // Match the ordered item, not the first one in reach: a dropped artifact
  // can lie on top of a crate.
  const loot = state.loot.find(
    (l) =>
      l.id === cmd.lootId &&
      Math.abs(unit.pos.x - l.pos.x) < ITEMS.INTERACTION_RADIUS &&
      Math.abs(unit.pos.y - l.pos.y) < ITEMS.INTERACTION_RADIUS,
  );

  if (!loot || !canCollect(unit, loot.id, state)) return null;

  const duration = calcChannelDuration(unit, ITEMS.BASE_PICKUP_TIME);
  const updated = startChanneling(unit, "Pickup", duration, loot.id);
  return { unit: updated, handled: true };
}

// A channelling soldier cannot move away: never start a non-explicit channel
// with a live enemy in threat range — fight (or flee) first, channel after
// (voidlock-9yy6r). Explicit player orders override this.
function hasThreatNearby(unit: Unit, state: GameState): boolean {
  return state.enemies.some(
    (e) =>
      e.state !== UnitState.Dead &&
      MathUtils.getDistance(e.pos, unit.pos) < AI.CHANNEL_THREAT_RADIUS &&
      // One behind a wall is no threat, and waiting for it may never end
      isCellVisible(state, Math.floor(e.pos.x), Math.floor(e.pos.y)),
  );
}

function isUnitAtObjectiveTarget(unit: Unit, obj: { targetCell?: { x: number; y: number } }): boolean {
  return !!(
    obj.targetCell &&
    Math.abs(unit.pos.x - (obj.targetCell.x + 0.5)) < ITEMS.INTERACTION_RADIUS &&
    Math.abs(unit.pos.y - (obj.targetCell.y + 0.5)) < ITEMS.INTERACTION_RADIUS
  );
}

function isObjectiveClaimable(
  unit: Unit,
  objId: string,
  hasExplicitPickup: boolean,
  context: BehaviorContext,
): boolean {
  const isClaimedByMe = hasExplicitPickup || context.claimedObjectives?.get(objId) === unit.id;
  return !context.claimedObjectives || !context.claimedObjectives.has(objId) || isClaimedByMe;
}

function handleObjectiveInteraction(
  unit: Unit,
  state: GameState,
  context: BehaviorContext,
): BehaviorResult | null {
  if (unit.archetypeId === "vip" || !state.objectives) return null;

  for (const obj of state.objectives) {
    // Only Recover objectives are collected: an Escort objective marks the
    // extraction cell and only the VIP completes it (voidlock-5oj4c)
    if (!canCollect(unit, obj.id, state)) continue;

    const hasExplicitPickup =
      unit.activeCommand?.type === CommandType.PICKUP &&
      (unit.activeCommand).lootId === obj.id;

    if (state.missionType === MissionType.Prologue && !hasExplicitPickup) continue;

    const isAtTarget = isUnitAtObjectiveTarget(unit, obj);
    const isUnclaimedOrMine = isObjectiveClaimable(unit, obj.id, hasExplicitPickup, context);

    if (!isAtTarget || !isUnclaimedOrMine) continue;
    // A pickup the AI ordered for itself still waits for the area to clear;
    // a player's order (manual orders switch the AI off) does not
    const playerOrdered = hasExplicitPickup && unit.aiEnabled === false;
    if (!playerOrdered && hasThreatNearby(unit, state)) continue;
    if (!hasExplicitPickup && !mayFetch(unit, obj, state)) continue;

    Logger.info(`InteractionBehavior: Unit ${unit.id} at target for objective ${obj.id}. Starting Pickup/Collect.`);

    const needsCarrying = !!obj.carryRequired;
    const baseTime = needsCarrying ? ITEMS.BASE_PICKUP_TIME : ITEMS.BASE_COLLECT_TIME;
    const duration = calcChannelDuration(unit, baseTime);
    const updated = startChanneling(unit, needsCarrying ? "Pickup" : "Collect", duration, obj.id);

    if (context.claimedObjectives) {
      context.claimedObjectives.set(obj.id, updated.id);
    }
    return { unit: updated, handled: true };
  }

  return null;
}

function handleExtractionInteraction(
  unit: Unit,
  state: GameState,
  context: BehaviorContext,
): BehaviorResult | null {
  if (!state.map.extraction) return null;

  const ext = state.map.extraction;
  const objectivesReady = allObjectivesReady(state);

  const isAtExtraction = MathUtils.sameCellPosition(unit.pos, ext);
  const isVipAtExtraction = unit.archetypeId === "vip" && isAtExtraction;
  const isExplicitExtract =
    unit.activeCommand?.type === CommandType.EXTRACT ||
    unit.activeCommand?.label === "Extracting";
  const isLowHP = unit.hp < unit.maxHp * AI.LOW_HP_THRESHOLD;
  
  const isMapDiscovered = context.isMapFullyDiscovered;

  const shouldExtract =
    isAtExtraction &&
    ((objectivesReady && (isMapDiscovered || !unit.aiEnabled)) ||
     isVipAtExtraction || isExplicitExtract || isLowHP);

  if (!shouldExtract) return null;
  // Autonomous extraction waits until the immediate area is clear; explicit
  // orders and VIPs extract regardless (voidlock-9yy6r).
  if (!isExplicitExtract && !isVipAtExtraction && hasThreatNearby(unit, state)) {
    return null;
  }

  const duration = calcChannelDuration(unit, ITEMS.BASE_EXTRACT_TIME);
  const updated = startChanneling(unit, "Extract", duration);
  // An individual player's order can finish ahead of the VIP.
  if (
    unit.aiEnabled === false &&
    unit.activeCommand?.type === CommandType.EXTRACT &&
    unit.activeCommand.unitIds.length === 1
  ) {
    updated.activeCommand = unit.activeCommand;
  }
  return { unit: updated, handled: true };
}

export class InteractionBehavior implements Behavior<BehaviorContext> {
  public readonly name = "Interaction";
  public readonly priority = 1;
  constructor(_gameGrid: GameGrid) {}

  public ownsPlan(plan: AIPlan): boolean {
    return ["Pickup", "Collect", "Extract"].includes(plan.behavior);
  }

  public evaluate({
    unit,
    state,
    context,
    director,
  }: BehaviorEvalParams<BehaviorContext>): BehaviorResult {
    let currentUnit = { ...unit };
    if (currentUnit.state === UnitState.Channeling) {
      return { unit: currentUnit, handled: true };
    }
    if (currentUnit.state !== UnitState.Idle && currentUnit.state !== UnitState.Attacking) {
      return { unit: currentUnit, handled: false };
    }

    const lootResult = handleLootInteraction(currentUnit, state);
    if (lootResult) return lootResult;

    const objResult = handleObjectiveInteraction(currentUnit, state, context);
    if (objResult) return objResult;

    const extResult = handleExtractionInteraction(currentUnit, state, context);
    if (extResult) return extResult;

    if (currentUnit.activeCommand?.type === CommandType.USE_ITEM) {
      currentUnit = context.executeCommand({
        unit: currentUnit,
        cmd: currentUnit.activeCommand,
        state,
        isManual: true,
        director,
      });
      return { unit: currentUnit, handled: true };
    }

    return { unit: currentUnit, handled: false };
  }
}
