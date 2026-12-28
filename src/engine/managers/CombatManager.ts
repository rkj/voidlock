import { healthAfterHit } from "@src/engine/tutorialAlien";
import type {
  GameState,
  Unit,
  Enemy,
  Attacker,
  Turret,
  Weapon} from "@src/shared/types";
import {
  UnitState,
  CommandType,
  MissionType,
  WeaponLibrary
} from "@src/shared/types";
import type { LineOfSight } from "@src/engine/LineOfSight";
import type { PRNG } from "@src/shared/PRNG";
import type { StatsManager } from "./StatsManager";
import { isCellVisible } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { COMBAT } from "@src/engine/config/GameConstants";
import { noteKill } from "@src/engine/causeOfDeath";

export interface HandleAttackParams {
  attacker: Attacker;
  target: Unit | Enemy | Turret;
  stats: {
    damage: number;
    fireRate: number;
    accuracy: number;
    attackRange: number;
  };
  state: GameState;
  prng: PRNG;
  onKilled?: () => void;
}

/** The chance that an attack at this distance lands. */
function hitChance(accuracy: number, range: number, distance: number): number {
  const chance =
    (accuracy / COMBAT.HIT_CHANCE_NORM) *
    (range / Math.max(COMBAT.MIN_DISTANCE, distance));
  return Math.max(
    COMBAT.MIN_HIT_CHANCE,
    Math.min(COMBAT.MAX_HIT_CHANCE, chance),
  );
}

/**
 * What the soldier can expect to do with this weapon at this distance, per
 * unit of time. Their speed scales both weapons alike, so it is left out.
 */
function damageRate(unit: Unit, weapon: Weapon, distance: number): number {
  const accuracy =
    unit.stats.soldierAim +
    weapon.accuracy +
    unit.stats.equipmentAccuracyBonus;
  return (
    (hitChance(accuracy, weapon.range, distance) * weapon.damage) /
    weapon.fireRate
  );
}

/**
 * Whether the alien's latest shot was at this soldier, where they still stand.
 * Who is shooting at you is no secret, seen or not.
 */
function isShooting(enemy: Enemy, unit: Unit, t: number): boolean {
  const aim = enemy.lastAttackTarget;
  if (!aim || enemy.lastAttackTime === undefined) return false;
  return (
    aim.x === unit.pos.x &&
    aim.y === unit.pos.y &&
    t - enemy.lastAttackTime <= enemy.fireRate * 2
  );
}

export class CombatManager {
  constructor(
    private los: LineOfSight,
    private statsManager: StatsManager,
  ) {}

  /**
   * Updates combat logic for a single unit. Handles target selection,
   * weapon switching, and attack execution.
   * @returns An object containing the updated unit and whether it is currently attacking.
   */
  public update(
    unit: Unit,
    state: GameState,
    prng: PRNG,
  ): { unit: Unit; isAttacking: boolean } {
    if (unit.state === UnitState.Extracted || unit.hp <= 0) {
      return { unit, isAttacking: false };
    }

    // 1. Preparation: ensure the correct weapon/stats are active
    let currentUnit = this.updateActiveWeapon(unit, state);

    // 2. Identification: All visible enemies in range
    const visibleEnemiesInRange = this.getVisibleEnemiesInRange(currentUnit, state);

    const enemiesInSameCell = state.enemies.filter(
      (enemy) => enemy.hp > 0 && MathUtils.sameCellPosition(enemy.pos, currentUnit.pos),
    );
    const isLockedInMelee = enemiesInSameCell.length > 0;

    // 3. Stickiness: Check if current forcedTarget is still valid
    let targetEnemy: Enemy | undefined;
    const stickyResult = this.resolveStickyTarget(currentUnit, visibleEnemiesInRange);
    currentUnit = stickyResult.unit;
    targetEnemy = stickyResult.target;

    // 4. New Target Acquisition (if no sticky target)
    if (!targetEnemy && visibleEnemiesInRange.length > 0) {
      const acquired = this.acquireTarget(currentUnit, visibleEnemiesInRange);
      if (acquired) {
        targetEnemy = acquired;
        currentUnit = { ...currentUnit, forcedTargetId: acquired.id };
      }
    }

    const policy = currentUnit.engagementPolicy || "ENGAGE";

    if (
      currentUnit.archetypeId !== "vip" &&
      targetEnemy &&
      (policy === "ENGAGE" ||
        policy === "AVOID" ||
        (isLockedInMelee && !this.holdsFireInMelee(currentUnit, state)) ||
        currentUnit.activeCommand?.type === CommandType.OVERWATCH_POINT)
    ) {
      if (this.los.hasLineOfFire(currentUnit.pos, targetEnemy.pos)) {
        const attack = this.executeAttack(currentUnit, targetEnemy, state, prng);
        // Firing does not break off a timed action
        if (unit.state !== UnitState.Channeling) return attack;
        return {
          unit: { ...attack.unit, state: UnitState.Channeling },
          isAttacking: false,
        };
      }
    }

    return { unit: currentUnit, isAttacking: false };
  }

  /**
   * The tutorial teaches that Ignore stops the firing, so a player's Ignore
   * holds there even with the alien in the soldier's cell, and while the AI
   * holds fire on top of it (voidlock-2vv9u).
   */
  private holdsFireInMelee(unit: Unit, state: GameState): boolean {
    if (state.missionType !== MissionType.Prologue) return false;
    const ordered =
      unit.engagementPolicySource === "Autonomous"
        ? unit.heldPolicy
        : {
            policy: unit.engagementPolicy,
            source: unit.engagementPolicySource,
          };
    return ordered?.policy === "IGNORE" && ordered.source === "Manual";
  }

  private getVisibleEnemiesInRange(unit: Unit, state: GameState): Enemy[] {
    return state.enemies.filter((enemy) => {
      if (enemy.hp <= 0) return false;
      const distance = MathUtils.getDistance(unit.pos, enemy.pos);
      if (distance > unit.stats.attackRange + COMBAT.RANGED_RANGE_BUFFER)
        return false;
      const cell = MathUtils.toCellCoord(enemy.pos);
      return isCellVisible(state, cell.x, cell.y) || isShooting(enemy, unit, state.t);
    });
  }

  private resolveStickyTarget(
    unit: Unit,
    visibleEnemiesInRange: Enemy[],
  ): { unit: Unit; target: Enemy | undefined } {
    if (!unit.forcedTargetId) return { unit, target: undefined };

    const sticky = visibleEnemiesInRange.find((e) => e.id === unit.forcedTargetId);
    if (sticky && this.los.hasLineOfFire(unit.pos, sticky.pos)) {
      return { unit, target: sticky };
    }
    return { unit: { ...unit, forcedTargetId: undefined }, target: undefined };
  }

  private acquireTarget(unit: Unit, visibleEnemiesInRange: Enemy[]): Enemy | undefined {
    let bestScore = -1;
    let bestTarget: Enemy | undefined;

    for (const enemy of visibleEnemiesInRange) {
      if (!this.los.hasLineOfFire(unit.pos, enemy.pos)) continue;

      const distance = MathUtils.getDistance(unit.pos, enemy.pos);
      const score =
        enemy.maxHp -
        enemy.hp +
        COMBAT.STICKY_TARGET_SCORE_NORM / Math.max(COMBAT.MIN_DISTANCE, distance);

      if (score > bestScore) {
        bestScore = score;
        bestTarget = enemy;
      } else if (score === bestScore && bestTarget) {
        const bestDist = MathUtils.getDistance(unit.pos, bestTarget.pos);
        if (distance < bestDist) {
          bestTarget = enemy;
        }
      }
    }

    return bestTarget;
  }

  private executeAttack(
    unit: Unit,
    targetEnemy: Enemy,
    state: GameState,
    prng: PRNG,
  ): { unit: Unit; isAttacking: boolean } {
    const attacked = this.handleAttack({
      attacker: unit,
      target: targetEnemy,
      stats: {
        damage: unit.stats.damage,
        fireRate: unit.stats.fireRate,
        accuracy: unit.stats.accuracy,
        attackRange: unit.stats.attackRange,
      },
      state,
      prng,
    });

    if (attacked) {
      if (targetEnemy.hp <= 0) {
        return {
          unit: {
            ...unit,
            kills: unit.kills + 1,
            forcedTargetId: undefined,
            state: UnitState.Attacking,
          },
          isAttacking: true,
        };
      }
      return { unit: { ...unit, state: UnitState.Attacking }, isAttacking: true };
    }
    // Engaged but on cooldown - still counts as attacking to prevent stutter-step
    return { unit: { ...unit, state: UnitState.Attacking }, isAttacking: true };
  }

  /**
   * Universal attack handler for both Units and Enemies.
   * Updates health, lastAttack fields and emits AttackEvents.
   * @returns True if the attack was executed (cooldown and LOS check passed).
   */
  public handleAttack(params: HandleAttackParams): boolean {
    const { attacker, target, stats, state, prng, onKilled } = params;
    if ((attacker.hp !== undefined && attacker.hp <= 0) || target.hp <= 0) {
      return false;
    }

    if (
      attacker.lastAttackTime === undefined ||
      state.t - attacker.lastAttackTime >= stats.fireRate
    ) {
      if (this.los.hasLineOfFire(attacker.pos, target.pos)) {
        this.performShot({ attacker, target, stats, state, prng, onKilled });
        return true;
      }
    }
    return false;
  }

  private performShot(params: HandleAttackParams): void {
    const { attacker, target, stats, state, prng, onKilled } = params;
    const distance = MathUtils.getDistance(attacker.pos, target.pos);

    if (prng.next() <= hitChance(stats.accuracy, stats.attackRange, distance)) {
      target.hp = healthAfterHit(target, stats.damage);
      const shooter = state.enemies.find((e) => e.id === attacker.id);
      if (shooter && "archetypeId" in target) {
        noteKill(target, shooter.type, state.t);
      }
      if (target.hp <= 0 && onKilled) {
        onKilled();
      }
    }

    this.updateAttackTiming(attacker, stats.fireRate, state.t);
    attacker.lastAttackTarget = { ...target.pos };

    // Emit Attack Event for feedback systems
    state.attackEvents ??= [];
    state.attackEvents = [
      ...state.attackEvents,
      {
        attackerId: attacker.id,
        attackerPos: { ...attacker.pos },
        targetId: target.id,
        targetPos: { ...target.pos },
        time: state.t,
      },
    ];
  }

  private updateAttackTiming(attacker: Attacker, fireRate: number, t: number): void {
    if (attacker.lastAttackTime === undefined) {
      attacker.lastAttackTime = t;
    } else {
      attacker.lastAttackTime += fireRate;
      // Safeguard: if we are too far behind (e.g. after a long pause or lag),
      // reset to current t to avoid "machine gun" catch-up.
      if (t - attacker.lastAttackTime > fireRate * 2) {
        attacker.lastAttackTime = t;
      }
    }
  }

  /**
   * Automatically switches the unit's active weapon based on the distance to visible enemies.
   * Against an adjacent enemy it takes the weapon that does more damage, and
   * the ranged weapon for others.
   * @returns A new unit reference if the active weapon was changed, otherwise the original unit.
   */
  public updateActiveWeapon(unit: Unit, state: GameState): Unit {
    if (!unit.rightHand && !unit.leftHand) return unit;

    const visibleEnemies = state.enemies.filter((enemy) => {
      if (enemy.hp <= 0) return false;
      const cell = MathUtils.toCellCoord(enemy.pos);
      return isCellVisible(state, cell.x, cell.y) || isShooting(enemy, unit, state.t);
    });

    const rightWeapon = unit.rightHand
      ? WeaponLibrary[unit.rightHand]
      : undefined;
    const leftWeapon = unit.leftHand ? WeaponLibrary[unit.leftHand] : undefined;

    if (!rightWeapon && !leftWeapon) return unit;

    let targetWeaponId = unit.activeWeaponId || unit.rightHand || unit.leftHand;

    // Only an alien that can be struck is worth drawing the blade for: one
    // behind a wall or door must not take the rifle off a shooter.
    const enemiesInMelee = visibleEnemies.filter((e) => {
      const meleeRange =
        (leftWeapon?.type === "Melee" ? leftWeapon.range : 1) +
        COMBAT.MELEE_RANGE_BUFFER;
      return (
        MathUtils.getDistance(unit.pos, e.pos) <= meleeRange &&
        this.los.hasLineOfFire(unit.pos, e.pos)
      );
    });

    if (enemiesInMelee.length > 0 && leftWeapon?.type === "Melee") {
      const nearest = Math.min(
        ...enemiesInMelee.map((e) => MathUtils.getDistance(unit.pos, e.pos)),
      );
      // The blade has no fixed claim: a gun that does more stays out
      targetWeaponId =
        rightWeapon &&
        damageRate(unit, rightWeapon, nearest) >
          damageRate(unit, leftWeapon, nearest)
          ? unit.rightHand
          : unit.leftHand;
    } else if (rightWeapon) {
      const enemiesInRanged = visibleEnemies.filter(
        (e) =>
          MathUtils.getDistance(unit.pos, e.pos) <=
          rightWeapon.range + COMBAT.RANGED_RANGE_BUFFER,
      );
      if (enemiesInRanged.length > 0) {
        targetWeaponId = unit.rightHand;
      }
    }

    if (targetWeaponId && unit.activeWeaponId !== targetWeaponId) {
      const updatedUnit = { ...unit, activeWeaponId: targetWeaponId };
      return this.statsManager.recalculateStats(updatedUnit);
    }

    return unit;
  }
}
