import { healthAfterHit } from "@src/engine/tutorialAlien";
import type {
  GameState,
  Enemy,
  Door,
  Turret} from "@src/shared/types";
import {
  EnemyType,
  EnemyArchetypeLibrary,
  UnitState
} from "@src/shared/types";
import type { GameGrid } from "@src/engine/GameGrid";
import type { Pathfinder } from "@src/engine/Pathfinder";
import type { LineOfSight } from "@src/engine/LineOfSight";
import type { PRNG } from "@src/shared/PRNG";
import type { IEnemyAI} from "@src/engine/ai/EnemyAI";
import { SwarmMeleeAI } from "@src/engine/ai/EnemyAI";
import { RangedKiteAI } from "@src/engine/ai/RangedKiteAI";
import { LurkerAI } from "@src/engine/ai/LurkerAI";
import { MarksmanAI } from "@src/engine/ai/MarksmanAI";
import { BroodTenderAI } from "@src/engine/ai/BroodTenderAI";
import { BreacherAI } from "@src/engine/ai/BreacherAI";
import { LeechAI } from "@src/engine/ai/LeechAI";
import { isTargetable } from "@src/engine/ai/targeting";
import type { CombatManager } from "./CombatManager";
import type { MovementManager } from "./MovementManager";
import {
  LEECH,
  SCRAP_REWARDS,
} from "@src/engine/config/GameConstants";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { noteKill } from "@src/engine/causeOfDeath";

export interface EnemyUpdateParams {
  state: GameState;
  dt: number;
  gameGrid: GameGrid;
  pathfinder: Pathfinder;
  los: LineOfSight;
  prng: PRNG;
  combatManager: CombatManager;
  doors: Map<string, Door>;
  destroyDoor?: (doorId: string) => void;
}

export class EnemyManager {
  private ai: Record<
    "Melee" | "Ranged" | "Ambush" | "Marksman" | "Tender" | "Breach" | "Leech",
    IEnemyAI
  >;
  private heals: { targetId: Enemy["id"]; amount: number }[] = [];
  private movementManager: MovementManager;

  constructor(movementManager: MovementManager) {
    this.ai = {
      Melee: new SwarmMeleeAI(),
      Ranged: new RangedKiteAI(),
      Ambush: new LurkerAI(),
      Marksman: new MarksmanAI(),
      Tender: new BroodTenderAI(),
      Breach: new BreacherAI(),
      Leech: new LeechAI(),
    };
    this.movementManager = movementManager;
  }

  /**
   * Adds a new enemy to the game state.
   */
  public addEnemy(state: GameState, enemy: Enemy) {
    state.enemies.push(enemy);
  }

  /**
   * Main update loop for all enemies. Handles AI, movement, combat, and mine explosions.
   */
  public update(params: EnemyUpdateParams) {
    const { state } = params;

    // 1. Mine Explosions (Can affect health of units/enemies)
    this.processMineExplosions(state);

    // 2. Enemy AI & Movement
    state.enemies = state.enemies.map((enemy) => {
      if (enemy.hp <= 0) return enemy;
      return this.updateEnemy(enemy, params);
    });
    this.applyHeals(state);

    this.processDeadEnemies(state);
  }

  /** Healing restores the living only, up to their full health. */
  private applyHeals(state: GameState): void {
    for (const { targetId, amount } of this.heals) {
      const patient = state.enemies.find((e) => e.id === targetId && e.hp > 0);
      if (patient) patient.hp = Math.min(patient.maxHp, patient.hp + amount);
    }
    this.heals = [];
  }

  private processMineExplosions(state: GameState): void {
    const triggeredMineIds = new Set<string>();
    state.mines.forEach((mine) => {
      const triggeringEnemy = state.enemies.find(
        (e) => e.hp > 0 && MathUtils.sameCellPosition(e.pos, mine.pos),
      );

      if (triggeringEnemy) {
        triggeredMineIds.add(mine.id);

        state.enemies.forEach((e) => {
          if (MathUtils.sameCellPosition(e.pos, mine.pos)) {
            e.hp = healthAfterHit(e, mine.damage);
          }
        });

        state.units.forEach((u) => {
          // Whoever has left the map is out of reach.
          if (u.state === UnitState.Dead || u.state === UnitState.Extracted) return;
          if (MathUtils.sameCellPosition(u.pos, mine.pos)) {
            u.hp = Math.max(0, u.hp - mine.damage);
            noteKill(u, "mine", state.t);
          }
        });
      }
    });

    state.mines = state.mines.filter((m) => !triggeredMineIds.has(m.id));
  }

  private updateEnemy(enemy: Enemy, params: EnemyUpdateParams): Enemy {
    const { state, dt, gameGrid, pathfinder, los, prng, combatManager, doors, destroyDoor } = params;
    const currentEnemy = { ...enemy };

    const arch =
      EnemyArchetypeLibrary[currentEnemy.type] ||
      EnemyArchetypeLibrary[EnemyType.SwarmMelee];
    const ai = this.ai[arch.ai];

    // A hive never moves, so it has nowhere to plan to (voidlock-g38yc)
    if (currentEnemy.type !== EnemyType.Hive) {
      const heal = (targetId: Enemy["id"], amount: number) =>
        this.heals.push({ targetId, amount });
      ai.think({ enemy: currentEnemy, state, grid: gameGrid, pathfinder, los, prng, doors, heal, destroyDoor });
    }

    const unitsInRange = state.units.filter(
      (unit) =>
        isTargetable(unit) &&
        MathUtils.getDistance(currentEnemy.pos, unit.pos) <=
          currentEnemy.attackRange + 0.5,
    );

    const unitsInSameCell = state.units.filter(
      (unit) =>
        isTargetable(unit) &&
        MathUtils.sameCellPosition(unit.pos, currentEnemy.pos),
    );
    const isLockedInMelee = unitsInSameCell.length > 0;

    const turret = ai.turretTarget?.(currentEnemy, state);
    const isShootingSentry =
      !!turret && this.attackTurret(currentEnemy, turret, combatManager, state, prng);

    const chosen = ai.fireTarget?.(currentEnemy, state);
    const isAttacking = isShootingSentry || (chosen !== null && this.tryEnemyAttack({
      chosen,
      los,
      enemy: currentEnemy,
      unitsInRange,
      unitsInSameCell,
      isLockedInMelee,
      combatManager,
      state,
      prng,
    }));
    if (isAttacking) ai.afterShot?.(currentEnemy, state);

    return this.handleEnemyMovement({ enemy: currentEnemy, isAttacking, isLockedInMelee, dt, doors });
  }

  /** A sentry that loses all its health is removed, and not refunded. */
  private attackTurret(
    enemy: Enemy,
    turret: Turret,
    combatManager: CombatManager,
    state: GameState,
    prng: PRNG,
  ): boolean {
    const shot = combatManager.handleAttack({
      attacker: enemy,
      target: turret,
      stats: {
        damage: LEECH.TURRET_DAMAGE,
        fireRate: enemy.fireRate,
        accuracy: enemy.accuracy,
        attackRange: enemy.attackRange,
      },
      state,
      prng,
    });
    if (turret.hp <= 0) {
      state.turrets = state.turrets.filter((t) => t.id !== turret.id);
    }
    return shot;
  }

  private tryEnemyAttack(params: {
    chosen?: GameState["units"][number];
    los: LineOfSight;
    enemy: Enemy;
    unitsInRange: GameState["units"];
    unitsInSameCell: GameState["units"];
    isLockedInMelee: boolean;
    combatManager: CombatManager;
    state: GameState;
    prng: PRNG;
  }): boolean {
    const { chosen, los, enemy, unitsInRange, unitsInSameCell, isLockedInMelee, combatManager, state, prng } = params;
    if (unitsInRange.length === 0) return false;
    if (enemy.path && enemy.path.length > 0 && !isLockedInMelee) return false;

    // A soldier in the same cell comes first, then the first in range that
    // the enemy has a line of fire to (voidlock-59tgw)
    const candidates = chosen
      ? unitsInRange.filter((u) => u.id === chosen.id)
      : unitsInRange;
    const targetUnit =
      (isLockedInMelee && !chosen ? unitsInSameCell.find((u) => unitsInRange.includes(u)) : undefined) ??
      candidates.find((u) => los.hasLineOfFire(enemy.pos, u.pos));
    if (!targetUnit) return false;

    return combatManager.handleAttack({
      attacker: enemy,
      target: targetUnit,
      stats: {
        damage: enemy.damage,
        fireRate: enemy.fireRate,
        accuracy: enemy.accuracy,
        attackRange: enemy.attackRange,
      },
      state,
      prng,
    });
  }

  private handleEnemyMovement(params: {
    enemy: Enemy;
    isAttacking: boolean;
    isLockedInMelee: boolean;
    dt: number;
    doors: Map<string, Door>;
  }): Enemy {
    const { enemy, isAttacking, isLockedInMelee, dt, doors } = params;
    if (
      !isAttacking &&
      enemy.targetPos &&
      enemy.path &&
      enemy.path.length > 0
    ) {
      if (isLockedInMelee) {
        return { ...enemy, targetPos: undefined, path: [], state: UnitState.Idle };
      }
      return this.movementManager.handleMovement(enemy, enemy.speed, dt, doors);
    }

    if (!isAttacking && !enemy.targetPos) {
      return { ...enemy, state: UnitState.Idle };
    }

    return enemy;
  }

  private processDeadEnemies(state: GameState): void {
    const deadEnemies = state.enemies.filter((enemy) => enemy.hp <= 0);
    if (deadEnemies.length === 0) return;

    deadEnemies.forEach((enemy) => {
      state.stats.aliensKilled++;
      if (enemy.difficulty === 2) {
        state.stats.elitesKilled++;
        state.stats.scrapGained += SCRAP_REWARDS.ELITE_KILL;
      } else if (enemy.difficulty >= 3) {
        state.stats.elitesKilled++;
        state.stats.scrapGained += SCRAP_REWARDS.BOSS_KILL;
      }
    });
    state.enemies = state.enemies.filter((enemy) => enemy.hp > 0);
  }
}
