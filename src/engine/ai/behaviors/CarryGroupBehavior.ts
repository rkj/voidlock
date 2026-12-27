import { cellCenter } from "@src/shared/types/geometry";
import type {
  AIPlan,
  Enemy,
  GameState,
  Objective,
  Unit,
  Vector2,
} from "@src/shared/types";
import { CommandType, UnitState } from "@src/shared/types";
import { asLootId } from "@src/shared/types/ids";
import type { BehaviorContext } from "@src/engine/interfaces/AIContext";
import type { GameGrid } from "@src/engine/GameGrid";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { isCellVisible } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { cellKey, walkDistances } from "@src/engine/ai/walkDistances";
import { findAnchor, mayFetch } from "@src/engine/ai/carryDuty";
import { AI } from "@src/engine/config/GameConstants";
import type { Behavior, BehaviorEvalParams, BehaviorResult } from "./Behavior";
import {
  allObjectivesReady,
  canCollect,
  isCarried,
} from "./BehaviorUtils";

const LABEL = "Covering";

type Params = BehaviorEvalParams<BehaviorContext>;

/**
 * Search & Recover once an artifact is in hand: the squad stays together. The
 * slowest carrier sets the pace, everyone else keeps within a few cells of
 * them and fights what comes near. The carrier leads the way to the next
 * artifact and, once all of them are held, to extraction.
 */
export class CarryGroupBehavior implements Behavior<BehaviorContext> {
  public readonly name = "CarryGroup";
  public readonly priority = 1.5;

  constructor(
    private gameGrid: GameGrid,
    private los: LineOfSight,
  ) {}

  public ownsPlan(_plan: AIPlan): boolean {
    return false;
  }

  public evaluate(params: Params): BehaviorResult {
    const { unit, state, context, doors } = params;
    const skip = { unit, handled: false };
    if (
      unit.archetypeId === "vip" ||
      unit.commandQueue.length > 0 ||
      !context.agentControlEnabled ||
      unit.aiEnabled === false
    ) {
      return skip;
    }
    const anchor = findAnchor(state);
    const extraction = state.map.extraction;
    if (!anchor || !extraction) return skip;
    const allReady = allObjectivesReady(state);
    if (anchor.id === unit.id) {
      return allReady ? this.extract(params) : this.lead(params);
    }

    const distances = walkDistances({
      grid: this.gameGrid,
      start: MathUtils.toCellCoord(anchor.pos),
      doors,
      maxSteps: state.map.width * state.map.height,
    });
    const stepsFromAnchor = (cell: Vector2) =>
      distances.get(cellKey(cell)) ?? Infinity;

    // The group is at the door: everyone leaves
    if (allReady && stepsFromAnchor(extraction) <= AI.ESCORT_RADIUS) {
      return this.extract(params);
    }

    const cell = MathUtils.toCellCoord(unit.pos);
    if (stepsFromAnchor(cell) > AI.ESCORT_FOLLOW_DISTANCE) {
      return this.moveTo(params, MathUtils.toCellCoord(anchor.pos));
    }

    const near = (pos: Vector2) =>
      stepsFromAnchor(MathUtils.toCellCoord(pos)) <= AI.ESCORT_RADIUS;

    const artifact = this.artifactInReach(params, near);
    if (artifact) return this.pickUp(params, artifact);

    const threat = this.threatOutOfShot(unit, state, near);
    if (threat) return this.moveTo(params, MathUtils.toCellCoord(threat.pos));

    return { unit: this.holdWithGroup(unit, near), handled: true };
  }

  /**
   * The pace-setting carrier walks to a known artifact so that the escort can
   * pick it up. With none in sight they explore and fight as usual.
   */
  private lead(params: Params): BehaviorResult {
    const { unit, state } = params;
    const next = state.objectives.find(
      (o) =>
        o.carryRequired &&
        o.state === "Pending" &&
        o.targetCell &&
        !isCarried(o.id, state) &&
        (o.visible || isCellVisible(state, o.targetCell.x, o.targetCell.y)),
    );
    if (!next?.targetCell) return { unit, handled: false };
    return this.moveTo(params, next.targetCell);
  }

  /** An artifact lying beside the group, which costs it nothing to take. */
  private artifactInReach(
    { unit, state, context }: Params,
    near: (pos: Vector2) => boolean,
  ): Objective | undefined {
    return state.objectives.find((o) => {
      if (!o.carryRequired || !o.targetCell) return false;
      const claimer = context.claimedObjectives?.get(o.id);
      return (
        (!claimer || claimer === unit.id) &&
        canCollect(unit, o.id, state) &&
        mayFetch(unit, o, state) &&
        near(o.targetCell) &&
        (o.visible || isCellVisible(state, o.targetCell.x, o.targetCell.y))
      );
    });
  }

  /** The nearest enemy beside the group that this soldier cannot shoot. */
  private threatOutOfShot(
    unit: Unit,
    state: GameState,
    near: (pos: Vector2) => boolean,
  ): Enemy | undefined {
    if (unit.engagementPolicy === "IGNORE") return undefined;
    const canShoot = (e: Enemy) =>
      MathUtils.getDistance(unit.pos, e.pos) <= unit.stats.attackRange &&
      this.los.hasLineOfFire(unit.pos, e.pos);
    const threats = state.enemies.filter(
      (e) =>
        e.hp > 0 &&
        near(e.pos) &&
        isCellVisible(state, Math.floor(e.pos.x), Math.floor(e.pos.y)),
    );
    if (threats.some(canShoot)) return undefined;
    return threats.sort(
      (a, b) =>
        MathUtils.getDistance(unit.pos, a.pos) -
        MathUtils.getDistance(unit.pos, b.pos),
    )[0];
  }

  /** Stands still, unless already walking somewhere beside the group. */
  private holdWithGroup(unit: Unit, near: (pos: Vector2) => boolean): Unit {
    const walking =
      unit.state === UnitState.Moving || unit.state === UnitState.WaitingForDoor;
    if (!walking || (unit.targetPos && near(unit.targetPos))) return unit;
    return {
      ...unit,
      state: UnitState.Idle,
      path: undefined,
      targetPos: undefined,
      activeCommand: undefined,
      activePlan: undefined,
      explorationTarget: undefined,
    };
  }

  private extract({ unit, state, context, director }: Params): BehaviorResult {
    if (unit.activeCommand?.type === CommandType.EXTRACT) {
      return { unit, handled: true };
    }
    const updated = context.executeCommand({
      unit: { ...unit, activePlan: undefined, explorationTarget: undefined },
      cmd: {
        type: CommandType.EXTRACT,
        unitIds: [unit.id],
        label: "Extracting",
      },
      state,
      isManual: false,
      director,
    });
    return { unit: updated, handled: !!updated.activeCommand };
  }

  private moveTo(
    { unit, state, context, director }: Params,
    cell: Vector2,
  ): BehaviorResult {
    const cmd = unit.activeCommand;
    if (
      cmd?.type === CommandType.MOVE_TO &&
      cmd.label === LABEL &&
      MathUtils.sameCellPosition(cmd.target, cell) &&
      unit.state !== UnitState.Idle
    ) {
      return { unit, handled: true };
    }
    const updated = context.executeCommand({
      unit: { ...unit, activePlan: undefined, explorationTarget: undefined },
      cmd: {
        type: CommandType.MOVE_TO,
        unitIds: [unit.id],
        target: cellCenter(cell),
        label: LABEL,
      },
      state,
      isManual: false,
      director,
    });
    return { unit: updated, handled: true };
  }

  private pickUp(
    { unit, state, context, director }: Params,
    artifact: Objective,
  ): BehaviorResult {
    context.claimedObjectives?.set(artifact.id, unit.id);
    const cmd = unit.activeCommand;
    if (cmd?.type === CommandType.PICKUP && cmd.lootId === artifact.id) {
      return { unit, handled: true };
    }
    const updated = context.executeCommand({
      unit: { ...unit, activePlan: undefined, explorationTarget: undefined },
      cmd: {
        type: CommandType.PICKUP,
        unitIds: [unit.id],
        lootId: asLootId(artifact.id),
        label: "Recovering",
      },
      state,
      isManual: false,
      director,
    });
    return { unit: updated, handled: true };
  }
}
