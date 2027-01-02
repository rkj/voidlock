import type {
  GameState,
  Unit,
  Vector2,
  Door} from "@src/shared/types";
import {
  UnitState,
  CommandType
} from "@src/shared/types";
import type { PRNG } from "@src/shared/PRNG";
import type { GameGrid } from "@src/engine/GameGrid";
import type { Pathfinder } from "@src/engine/Pathfinder";
import type { LineOfSight } from "@src/engine/LineOfSight";
import type { LootManager } from "./LootManager";
import { StatsManager } from "./StatsManager";
import type { MovementManager } from "./MovementManager";
import { CombatManager } from "./CombatManager";
import { UnitAI } from "./UnitAI";
import { releaseHoldFire } from "@src/engine/ai/holdFire";
import { CommandExecutor } from "./CommandExecutor";
import type { ExecuteCommandParams } from "./CommandExecutor";
import { FormationManager } from "./FormationManager";
import { ItemDistributionService } from "./ItemDistributionService";
import { UnitStateManager } from "./UnitStateManager";
import type { IDirector } from "@src/engine/interfaces/IDirector";
import type { AIContext } from "@src/engine/interfaces/AIContext";
import { isCellVisible, countDiscoveredCells } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { MapUtils } from "@src/shared/utils/MapUtils";
import { MOVEMENT } from "@src/engine/config/GameConstants";
import {
  isMapFullyDiscovered,
  hasExtractionThreat,
  walkableFrom,
  canCollect,
} from "@src/engine/ai/behaviors/BehaviorUtils";

const PERSISTENT_COMMAND_TYPES = new Set([
  CommandType.PICKUP,
  CommandType.ESCORT_UNIT,
  CommandType.EXPLORE,
  CommandType.OVERWATCH_POINT,
  CommandType.USE_ITEM,
  CommandType.EXTRACT,
]);

// Orders that only make progress while the unit walks to their target
const MOVEMENT_COMMAND_TYPES = new Set([
  CommandType.MOVE_TO,
  CommandType.PICKUP,
  CommandType.EXTRACT,
]);

export interface UnitManagerConstructorParams {
  gameGrid: GameGrid;
  pathfinder: Pathfinder;
  movementManager: MovementManager;
  los: LineOfSight;
  agentControlEnabled: boolean;
  artifactSpeedBonus?: number;
  /** A cell the squad can stand on; floor out of reach of it is ignored. */
  origin?: Vector2;
  /** The map's doors, all of which the squad can get through from `origin`. */
  doors?: Map<string, Door>;
}

export interface UnitUpdateParams {
  state: GameState;
  dt: number;
  doors: Map<string, Door>;
  prng: PRNG;
  lootManager: LootManager;
  director?: IDirector;
}

interface UpdateUnitMovementParams {
  unit: Unit;
  state: GameState;
  dt: number;
  doors: Map<string, Door>;
  isAttacking: boolean;
}

interface HandleMovingUnitParams {
  unit: Unit;
  dt: number;
  doors: Map<string, Door>;
  isAttacking: boolean;
  isLockedInMelee: boolean;
}

interface InvalidationContext {
  hasNewEnemy: boolean;
  allVisibleEnemiesGone: boolean;
  enemiesInSight: boolean;
  /** Some of those went out of sight rather than died. */
  lostSightOfSome: boolean;
  areaRevealed: boolean;
  objectiveChanged: Set<string>;
}

interface SingleUnitUpdateContext {
  state: GameState;
  dt: number;
  doors: Map<string, Door>;
  prng: PRNG;
  lootManager: LootManager;
  director: IDirector | undefined;
  aiContext: AIContext;
  escortData: Map<string, { targetCell: Vector2; matchedSpeed?: number; stopEscorting?: boolean }>;
  invalidationCtx: InvalidationContext;
}

/**
 * Ends this unit's back-off from the enemies that are now out of sight, or
 * from all of them once it has set off on something else (voidlock-r5vq0).
 */
function endBackOffs(unit: Unit, visibleEnemyIds: Set<string>): Unit {
  const cmd = unit.activeCommand;
  const movedOn =
    !!cmd && !(cmd.type === CommandType.MOVE_TO && cmd.label === "Retreating");
  const over = Object.entries(unit.backedOff ?? {}).filter(
    ([id, done]) => !done && (movedOn || !visibleEnemyIds.has(id)),
  );
  if (over.length === 0) return unit;
  const backedOff = { ...unit.backedOff };
  for (const [id] of over) backedOff[id] = true;
  return { ...unit, backedOff };
}

/** The squad's medkits that no soldier is using or setting out to use. */
function countFreeMedkits(state: GameState): number {
  const inUse = state.units.filter(
    (u) =>
      u.hp > 0 &&
      u.activeCommand?.type === CommandType.USE_ITEM &&
      u.activeCommand.itemId === "medkit",
  ).length;
  return (state.squadInventory?.medkit ?? 0) - inUse;
}

export class UnitManager {
  private gameGrid: GameGrid;
  private pathfinder: Pathfinder;
  private agentControlEnabled: boolean;
  private totalFloorCells: number;
  private floorCells: Vector2[];
  private statsManager: StatsManager;
  private movementManager: MovementManager;
  private combatManager: CombatManager;
  private formationManager: FormationManager;
  private unitAi: UnitAI;
  private commandExecutor: CommandExecutor;
  private itemDistributionService: ItemDistributionService;
  private unitStateManager: UnitStateManager;

  private lastDiscoveredCellsCount: number = 0;
  private lastObjectiveStates: Map<string, string> = new Map();
  private lastVisibleEnemyIds: Set<string> = new Set();

  constructor(params: UnitManagerConstructorParams) {
    const { gameGrid, pathfinder, movementManager, los, agentControlEnabled, origin, doors } = params;
    this.gameGrid = gameGrid;
    this.pathfinder = pathfinder;
    this.agentControlEnabled = agentControlEnabled;
    // Floor that no door or corridor leads to can never be discovered and must
    // not keep the squad waiting for it (voidlock-errwj)
    const reachable = origin
      ? walkableFrom(gameGrid, origin, { doors, canUnlock: true })
      : [];
    this.floorCells =
      reachable.length > 0
        ? reachable
        : gameGrid
            .getGraph()
            .cells.flat()
            .filter((c) => c.type === "Floor");
    this.totalFloorCells = this.floorCells.length;
    this.statsManager = new StatsManager(params.artifactSpeedBonus);
    this.movementManager = movementManager;
    this.combatManager = new CombatManager(los, this.statsManager);
    this.formationManager = new FormationManager();
    this.unitAi = new UnitAI(gameGrid, los);
    this.commandExecutor = new CommandExecutor(pathfinder);
    this.itemDistributionService = new ItemDistributionService();
    this.unitStateManager = new UnitStateManager(
      this.commandExecutor,
      this.statsManager,
    );
  }

  /**
   * Recalculates unit stats based on archetypes, equipment, and carried objectives.
   * @param unit The unit to update
   * @returns a new unit reference with updated stats
   */
  public recalculateStats(unit: Unit): Unit {
    return this.statsManager.recalculateStats(unit);
  }

  /**
   * Returns the combat manager instance used by the unit manager.
   */
  public getCombatManager(): CombatManager {
    return this.combatManager;
  }

  private invalidatePlan(unit: Unit): Unit {
    if (unit.activePlan) {
      let updatedUnit = {
        ...unit,
        activePlan: undefined,
        explorationTarget: undefined,
      };

      // Reset movement state so behaviors can re-evaluate and take over immediately
      if (
        unit.state === UnitState.Moving ||
        unit.state === UnitState.WaitingForDoor
      ) {
        updatedUnit = {
          ...updatedUnit,
          state: UnitState.Idle,
          targetPos: undefined,
          path: undefined,
        };
        // The AI's own order goes with its path, so that it can issue it
        // again: an order without movement is never completed (voidlock-96drc)
        if (
          unit.aiEnabled !== false &&
          unit.activeCommand &&
          MOVEMENT_COMMAND_TYPES.has(unit.activeCommand.type)
        ) {
          updatedUnit = { ...updatedUnit, activeCommand: undefined };
        }
      }

      return updatedUnit;
    }
    return unit;
  }

  /**
   * Main update loop for all units. Handles AI, movement, combat, and command execution.
   * Uses an immutable pattern to update the game state.
   */
  public update(params: UnitUpdateParams) {
    const { state, dt, doors, prng, lootManager, director } = params;

    // 0. Update global tracking for invalidation triggers (ADR 0056)
    const discoveredCount = countDiscoveredCells(state);
    const areaRevealed = this.lastDiscoveredCellsCount > 0 && discoveredCount > this.lastDiscoveredCellsCount;
    this.lastDiscoveredCellsCount = discoveredCount;

    const objectiveChanged = new Set<string>();
    state.objectives?.forEach(obj => {
      const lastState = this.lastObjectiveStates.get(obj.id);
      if (lastState !== undefined && lastState !== obj.state) {
        objectiveChanged.add(obj.id);
      }
      this.lastObjectiveStates.set(obj.id, obj.state);
    });

    const visibleEnemies = state.enemies.filter((e) => {
      if (e.hp <= 0) return false;
      const cell = MathUtils.toCellCoord(e.pos);
      return isCellVisible(state, cell.x, cell.y);
    });
    const currentVisibleIds = new Set(visibleEnemies.map((e) => e.id));

    let hasNewEnemy = false;
    for (const id of currentVisibleIds) {
      if (!this.lastVisibleEnemyIds.has(id)) {
        hasNewEnemy = true;
        break;
      }
    }

    const allVisibleEnemiesGone = this.lastVisibleEnemyIds.size > 0 && currentVisibleIds.size === 0;
    const lostSightOfSome =
      allVisibleEnemiesGone &&
      state.enemies.some((e) => e.hp > 0 && this.lastVisibleEnemyIds.has(e.id));

    // 1. Calculate currently claimed objectives (by units already pursuing them)
    const claimedObjectives = this.calculateClaimedObjectives(state);

    this.itemDistributionService.releaseSlowClaims(state, claimedObjectives);

    // 2. Identify opportunistic item assignments
    const itemAssignments = this.itemDistributionService.updateItemAssignments(
      state,
      claimedObjectives,
    );

    // 3. Process escort formations
    const escortData = this.processEscortFormations(state);

    // 4. Prepare AI context
    const explorationClaims = new Map<string, Vector2>();
    for (const u of state.units) {
      if (u.explorationTarget) {
        explorationClaims.set(u.id, u.explorationTarget);
      }
    }

    const isFullyDiscovered = isMapFullyDiscovered(state, this.totalFloorCells, this.floorCells);

    const aiContext: AIContext = {
      agentControlEnabled: this.agentControlEnabled,
      totalFloorCells: this.totalFloorCells,
      isMapFullyDiscovered: isFullyDiscovered,
      gridState: state.gridState,
      claimedObjectives,
      explorationClaims,
      itemAssignments,
      itemGrid: this.itemDistributionService.getItemGrid(),
      freeMedkits: { count: countFreeMedkits(state) },
      executeCommand: (execParams) =>
        this.commandExecutor.executeCommand(execParams),
    };

    // 5. Update each unit
    const unitUpdateCtx: SingleUnitUpdateContext = {
      state,
      dt,
      doors,
      prng,
      lootManager,
      director,
      aiContext,
      escortData,
      invalidationCtx: {
        hasNewEnemy,
        allVisibleEnemiesGone,
        enemiesInSight: currentVisibleIds.size > 0,
        lostSightOfSome,
        areaRevealed,
        objectiveChanged,
      },
    };
    const updatedUnits = state.units.map((unit) =>
      this.updateSingleUnit(endBackOffs(unit, currentVisibleIds), unitUpdateCtx),
    );

    state.units = updatedUnits;
    this.lastVisibleEnemyIds = currentVisibleIds;
  }

  private updateSingleUnit(unit: Unit, ctx: SingleUnitUpdateContext): Unit {
    const { state, dt, doors, prng, lootManager, director, aiContext, escortData, invalidationCtx } = ctx;

    if (unit.state === UnitState.Extracted || unit.hp <= 0) return unit;

    let currentUnit = this.statsManager.recalculateStats(unit);
    currentUnit = this.dropStalePickup(currentUnit, state);

    // A. COMMAND QUEUE (Execute next pending command)
    currentUnit = this.unitStateManager.processCommandQueue(currentUnit, state, director);

    // B. ESCORT DATA (Apply formation offsets and speed sync)
    currentUnit = this.applyEscortLogic(currentUnit, escortData);

    // C. CHANNELING (Handle timed actions)
    currentUnit = this.unitStateManager.processChanneling({ unit: currentUnit, state, dt, lootManager, director });

    if (currentUnit.state === UnitState.Extracted) return currentUnit;

    // A soldier at a timed action stays put and shoots back (voidlock-ellua).
    // Whatever walk they held fire for is over.
    if (currentUnit.state === UnitState.Channeling) {
      return this.combatManager.update(releaseHoldFire(currentUnit), state, prng).unit;
    }

    // D. COMBAT (Unit's own attacks)
    const combatResult = this.combatManager.update(currentUnit, state, prng);
    currentUnit = combatResult.unit;
    const isAttacking = combatResult.isAttacking;

    // E. MOVEMENT (Execute current path)
    const prevMovingState = currentUnit.state;
    currentUnit = this.updateUnitMovement({ unit: currentUnit, state, dt, doors, isAttacking });

    // F. INVALIDATION TRIGGERS (ADR 0056)
    if (currentUnit.activePlan) {
      const shouldInvalidate = this.checkInvalidationTriggers(currentUnit, prevMovingState, invalidationCtx);
      if (shouldInvalidate) {
        currentUnit = this.invalidatePlan(currentUnit);
      }
    }

    // G. AI PROCESS (React to new position/state)
    currentUnit = this.unitAi.process({
      unit: currentUnit,
      state,
      dt,
      doors,
      prng,
      context: aiContext,
      director,
    });

    return currentUnit;
  }

  /**
   * Ends a pickup whose target was collected, carried off or never existed,
   * so that the next queued order can run (voidlock-vo6x4).
   */
  private dropStalePickup(unit: Unit, state: GameState): Unit {
    const cmd = unit.activeCommand;
    if (cmd?.type !== CommandType.PICKUP) return unit;
    if (canCollect(unit, cmd.lootId, state)) return unit;

    return {
      ...unit,
      activeCommand: undefined,
      activePlan: undefined,
      path: undefined,
      targetPos: undefined,
      state: UnitState.Idle,
    };
  }

  private checkInvalidationTriggers(
    unit: Unit,
    prevMovingState: string,
    ctx: InvalidationContext,
  ): boolean {
    if (!unit.activePlan) return false;
    const priority = unit.activePlan.priority;

    // 1. New enemy enters LOS -> Triggered for: Exploration (4) and Objective (3) plans
    if (ctx.hasNewEnemy && priority >= 3) return true;

    // 2. All visible enemies die -> Triggered for: Combat (2), Safety (0).
    // One that only drops out of sight does not cancel the walk: the walk
    // itself can take it out of view, and turning back brings it in again for
    // ever.
    if (
      ctx.allVisibleEnemiesGone &&
      !ctx.lostSightOfSome &&
      (priority === 0 || priority === 2)
    ) {
      return true;
    }

    // 3. Unit HP drops below 25% -> Triggered for: Everything except Safety (priority > 0)
    if (unit.hp < unit.maxHp * 0.25 && priority > 0) return true;

    // 4. New area revealed -> Triggered for: Exploration (4)
    if (ctx.areaRevealed && priority === 4) return true;

    // 5. Objective state changes -> Triggered for: Objective (3)
    if (ctx.objectiveChanged.size > 0 && priority === 3) return true;

    // 6. Waiting at a door -> Triggered for: Objective (3) and Exploration (4),
    // and for every plan while an alien is in sight to react to. With none in
    // sight, a walk to or from one goes on once the door opens.
    if ((priority >= 3 || ctx.enemiesInSight) && prevMovingState !== UnitState.WaitingForDoor && unit.state === UnitState.WaitingForDoor) return true;

    // 7. Unit reaches plan goal (Natural completion)
    if (!unit.targetPos && unit.state !== UnitState.Moving && unit.state !== UnitState.WaitingForDoor) return true;

    return false;
  }

  /**
   * Identifies which objectives are currently being pursued by units.
   */
  private calculateClaimedObjectives(state: GameState): Map<string, string> {
    const claimedObjectives = new Map<string, string>();
    const objectivePositions = new Map<string, { x: number; y: number } | null>();
    if (state.objectives) {
      for (const o of state.objectives) {
        objectivePositions.set(o.id, MapUtils.resolveObjectivePosition(o, state.enemies));
      }
    }

    for (const u of state.units) {
      if (u.state === UnitState.Dead || u.state === UnitState.Extracted)
        continue;

      if (u.channeling?.targetId) {
        claimedObjectives.set(u.channeling.targetId, u.id);
      }

      if (u.forcedTargetId) {
        const obj = state.objectives?.find(
          (o) => o.targetEnemyId === u.forcedTargetId,
        );
        if (obj) claimedObjectives.set(obj.id, u.id);
      }

      const activeCommand = u.activeCommand;
      if (activeCommand?.type === CommandType.PICKUP) {
        claimedObjectives.set(activeCommand.lootId, u.id);
      }

      if (
        activeCommand?.type === CommandType.MOVE_TO &&
        activeCommand.target &&
        activeCommand.label !== "Exploring"
      ) {
        const target = activeCommand.target;
        const obj = state.objectives?.find((o) => {
          const pos = objectivePositions.get(o.id);
          return pos && MathUtils.sameCellPosition(pos, target);
        });
        if (obj) claimedObjectives.set(obj.id, u.id);
      }
    }
    return claimedObjectives;
  }

  /**
   * Processes escort formation logic for all units currently in an ESCORT_UNIT state.
   */
  private processEscortFormations(state: GameState) {
    const escortGroups = new Map<string, Unit[]>();
    for (const u of state.units) {
      if (
        u.hp > 0 &&
        u.state !== UnitState.Dead &&
        u.state !== UnitState.Extracted &&
        u.activeCommand?.type === CommandType.ESCORT_UNIT
      ) {
        const targetId = u.activeCommand.targetId;
        let group = escortGroups.get(targetId);
        if (!group) {
          group = [];
          escortGroups.set(targetId, group);
        }
        group.push(u);
      }
    }

    const escortData = new Map<
      string,
      { targetCell: Vector2; matchedSpeed?: number; stopEscorting?: boolean }
    >();
    for (const [targetId, escorts] of escortGroups) {
      const targetUnit = state.units.find((u) => u.id === targetId);
      if (
        !targetUnit ||
        targetUnit.hp <= 0 ||
        targetUnit.state === UnitState.Dead ||
        targetUnit.state === UnitState.Extracted
      ) {
        for (const e of escorts) {
          escortData.set(e.id, {
            targetCell: { x: 0, y: 0 },
            stopEscorting: true,
          });
        }
        continue;
      }

      const roles = this.formationManager.assignEscortRoles(
        escorts,
        targetUnit,
        this.gameGrid,
      );
      for (const [unitId, slot] of roles) {
        escortData.set(unitId, slot);
      }
    }
    return escortData;
  }

  /**
   * Applies escort formation offsets and speed synchronization to a unit.
   */
  private applyEscortLogic(
    unit: Unit,
    escortData: Map<
      string,
      { targetCell: Vector2; matchedSpeed?: number; stopEscorting?: boolean }
    >,
  ): Unit {
    const eData = escortData.get(unit.id);
    if (!eData) return unit;

    if (eData.stopEscorting) {
      // Nobody left to escort: stop where we are and let the AI take over
      return {
        ...unit,
        activeCommand: undefined,
        path: undefined,
        targetPos: undefined,
        aiEnabled: true,
        state: UnitState.Idle,
      };
    }

    let updatedUnit = unit;
    if (eData.matchedSpeed !== undefined) {
      updatedUnit = {
        ...updatedUnit,
        stats: { ...updatedUnit.stats, speed: eData.matchedSpeed },
      };
    }

    const targetCell = eData.targetCell;
    const distToCenter = MathUtils.getDistance(
      updatedUnit.pos,
      MathUtils.getCellCenter(targetCell, updatedUnit.visualJitter),
    );

    if (distToCenter > MOVEMENT.ARRIVAL_THRESHOLD * 2) {
      if (
        !updatedUnit.targetPos ||
        !MathUtils.sameCellPosition(updatedUnit.targetPos, targetCell)
      ) {
        const path = this.pathfinder.findPath(
          MathUtils.toCellCoord(updatedUnit.pos),
          targetCell,
          true,
          true,
        );
        if (path) {
          if (path.length > 0) {
            updatedUnit = {
              ...updatedUnit,
              path,
              targetPos: MathUtils.getCellCenter(path[0], updatedUnit.visualJitter),
              state: UnitState.Moving,
            };
          } else {
            updatedUnit = {
              ...updatedUnit,
              path: undefined,
              targetPos: MathUtils.getCellCenter(targetCell, updatedUnit.visualJitter),
              state: UnitState.Moving,
            };
          }
        }
      }
    }
    return updatedUnit;
  }

  /**
   * Updates unit position and state based on its current movement path.
   */
  private updateUnitMovement(params: UpdateUnitMovementParams): Unit {
    const { unit, state, dt, doors, isAttacking } = params;
    const isMoving = !!unit.targetPos;
    const isLockedInMelee = this.isUnitLockedInMelee(unit, state);

    if (isMoving) {
      return this.handleMovingUnit({ unit, dt, doors, isAttacking, isLockedInMelee });
    }

    if (!isAttacking) {
      return this.handleIdleUnit(unit);
    }

    return unit;
  }

  private isUnitLockedInMelee(unit: Unit, state: GameState): boolean {
    // Aliens leave a waiting VIP alone, so it cannot be pinned by one
    if (unit.awaitingRescue) return false;
    return state.enemies.some(
      (enemy) => enemy.hp > 0 && MathUtils.sameCellPosition(enemy.pos, unit.pos),
    );
  }

  private handleMovingUnit({
    unit,
    dt,
    doors,
    isAttacking,
    isLockedInMelee,
  }: HandleMovingUnitParams): Unit {
    if (isLockedInMelee) {
      return { ...unit, state: UnitState.Attacking };
    }

    if (!isAttacking) {
      const moved = this.movementManager.handleMovement(unit, unit.stats.speed, dt, doors);
      return this.postProcessUnitMovement(moved, unit);
    }

    // If we are RUSHing, RETREATing or in IGNORE mode, we SHOULD be allowed to move while attacking
    const canMoveWhileAttacking =
      unit.aiProfile === "RUSH" ||
      unit.aiProfile === "RETREAT" ||
      unit.engagementPolicy === "IGNORE" ||
      unit.engagementPolicy === "AVOID" ||
      unit.activeCommand?.type === CommandType.ESCORT_UNIT ||
      // A wounded soldier shoots on the way back to the squad
      unit.activeCommand?.label === "Falling Back";

    if (canMoveWhileAttacking) {
      const moved = this.movementManager.handleMovement(unit, unit.stats.speed, dt, doors);
      let movedUnit = this.postProcessUnitMovement(moved, unit);
      if (movedUnit.state === UnitState.Moving) {
        movedUnit = { ...movedUnit, state: UnitState.Attacking };
      }
      return movedUnit;
    }

    return unit;
  }

  private postProcessUnitMovement(movedUnit: Unit, originalUnit: Unit): Unit {
    let updated = { ...movedUnit };

    // 1. Reset plan committedUntil if waiting for door (ADR 0056)
    if (updated.state === UnitState.WaitingForDoor && originalUnit.state !== UnitState.WaitingForDoor) {
      if (updated.activePlan && updated.activePlan.priority >= 3) {
        updated.activePlan = { ...updated.activePlan, committedUntil: 0 };
      }
    }

    // 2. Clear MOVE_TO command on arrival. A movement that was dropped short
    // of its destination also ends the orders that depend on getting there.
    if (updated.targetPos === undefined && originalUnit.targetPos !== undefined) {
      const goal =
        originalUnit.path?.[originalUnit.path.length - 1] ??
        originalUnit.targetPos;
      const activeType = updated.activeCommand?.type;
      if (
        activeType === CommandType.MOVE_TO ||
        (activeType &&
          MOVEMENT_COMMAND_TYPES.has(activeType) &&
          !MathUtils.sameCellPosition(updated.pos, goal))
      ) {
        updated.activeCommand = undefined;
      }
    }

    // 3. Record position history if cell changed
    if (updated.positionHistory) {
      const prevCell = MathUtils.toCellCoord(originalUnit.pos);
      const newCell = MathUtils.toCellCoord(updated.pos);
      if (newCell.x !== prevCell.x || newCell.y !== prevCell.y) {
        const last = updated.positionHistory[updated.positionHistory.length - 1];
        if (!(last?.x === newCell.x && last.y === newCell.y)) {
          updated.positionHistory = [...updated.positionHistory, newCell].slice(-6);
        }
      }
    }

    return updated;
  }

  private handleIdleUnit(unit: Unit): Unit {
    let updatedUnit = { ...unit, state: UnitState.Idle };
    // Clear non-persistent active commands if Idle
    const activeCmdType = updatedUnit.activeCommand?.type;

    if (activeCmdType && !PERSISTENT_COMMAND_TYPES.has(activeCmdType)) {
      updatedUnit = { ...updatedUnit, activeCommand: undefined };
    }
    return updatedUnit;
  }

  /**
   * Executes a specific command for a unit, updating its state or path.
   * @returns a new unit reference with the command applied
   */
  public executeCommand(params: ExecuteCommandParams): Unit {
    return this.commandExecutor.executeCommand(params);
  }

  /**
   * Cleans up dead units, records casualties and drops carried objectives.
   */
  public cleanupDeaths(state: GameState): void {
    let statsChanged = false;
    let newCasualties = state.stats.casualties;

    const nextUnits = state.units.map((unit) => {
      if (unit.hp <= 0 && unit.state !== UnitState.Dead) {
        statsChanged = true;
        newCasualties++;

        const updatedUnit = {
          ...unit,
          state: UnitState.Dead,
          carriedObjectiveId: undefined,
          extractionBlockedByThreat: undefined,
        };

        if (unit.carriedObjectiveId) {
          const objectiveId = unit.carriedObjectiveId;
          state.objectives = state.objectives.map((o) =>
            o.id === objectiveId
              ? {
                  ...o,
                  state: "Pending" as const,
                  targetCell: MathUtils.toCellCoord(unit.pos),
                }
              : o,
          );
        }
        return updatedUnit;
      }
      // Later units can kill the threat, and enemies can move out of sight
      // between the decision and the state sent to the HUD.
      if (unit.extractionBlockedByThreat && (unit.targetPos || !hasExtractionThreat(unit, state))) {
        return { ...unit, extractionBlockedByThreat: undefined };
      }
      return unit;
    });

    state.units = nextUnits;

    if (statsChanged) {
      state.stats = {
        ...state.stats,
        casualties: newCasualties,
      };
    }
  }
}
