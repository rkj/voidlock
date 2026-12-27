import type { Enemy, GameState, Unit } from "@src/shared/types";
import { EnemyType } from "@src/shared/types";
import type { LineOfSight } from "@src/engine/LineOfSight";
import { SwarmMeleeAI, type ThinkParams } from "./EnemyAI";
import { TENDER } from "@src/engine/config/GameConstants";
import { MathUtils } from "@src/shared/utils/MathUtils";

/**
 * Keeps the other aliens alive: walks to the worst wounded and heals it, and
 * otherwise trails a fighter.
 */
export class BroodTenderAI extends SwarmMeleeAI {
  public override think(params: ThinkParams): void {
    const { enemy, state, grid, pathfinder, los, prng } = params;
    if (enemy.hp <= 0) return;

    if (enemy.healChannel) {
      this.channel(params);
      return;
    }

    if (state.t >= (enemy.healReadyAt ?? 0)) {
      const patient = this.worstOff(params);
      if (patient) {
        if (this.inReach(enemy, patient, los)) {
          this.holdStill(enemy);
          enemy.healChannel = {
            targetId: patient.id,
            startedAt: state.t,
            completesAt: state.t + TENDER.CHANNEL_MS,
            hp: enemy.hp,
          };
        } else {
          this.approach(params, patient.pos);
        }
        return;
      }
    }

    const prey = this.detectTarget(enemy, state, los);
    if (prey && this.canShoot(enemy, prey, los)) {
      this.holdStill(enemy);
      return;
    }
    const ally = this.nearestFighter(enemy, state);
    if (ally) {
      if (MathUtils.getDistance(enemy.pos, ally.pos) > TENDER.FOLLOW_RANGE) {
        this.approach(params, ally.pos);
      } else {
        this.holdStill(enemy);
      }
    } else if (prey) {
      this.handleEngage(enemy, prey, grid, pathfinder, state);
    } else {
      this.roam(enemy, grid, pathfinder, prng);
    }
  }

  /** Hands full while healing; otherwise the usual weak attack. */
  public fireTarget(enemy: Enemy): null | undefined {
    return enemy.healChannel ? null : undefined;
  }

  private channel(params: ThinkParams): void {
    const { enemy, state, los } = params;
    const channel = enemy.healChannel;
    if (!channel) return;
    this.holdStill(enemy);

    const patient = state.enemies.find(
      (e) => e.id === channel.targetId && e.hp > 0,
    );
    if (
      enemy.hp < channel.hp ||
      !patient ||
      !this.inReach(enemy, patient, los)
    ) {
      enemy.healChannel = undefined;
    } else if (state.t >= channel.completesAt) {
      params.heal?.(patient.id, TENDER.HEAL_AMOUNT);
      enemy.healChannel = undefined;
      enemy.healReadyAt = state.t + TENDER.COOLDOWN_MS;
    }
  }

  private isFighter(tender: Enemy, other: Enemy): boolean {
    return (
      other.id !== tender.id &&
      other.hp > 0 &&
      other.type !== EnemyType.Hive &&
      other.type !== EnemyType.BroodTender
    );
  }

  /** The most wounded fighter close by, ties settled by the engine PRNG. */
  private worstOff({ enemy, state, prng }: ThinkParams): Enemy | undefined {
    const wound = (e: Enemy) => e.maxHp - e.hp;
    const wounded = state.enemies.filter(
      (e) =>
        this.isFighter(enemy, e) &&
        wound(e) >= TENDER.MIN_WOUND &&
        MathUtils.getDistance(enemy.pos, e.pos) <= TENDER.SEEK_RANGE,
    );
    if (wounded.length === 0) return undefined;
    const most = Math.max(...wounded.map(wound));
    const worst = wounded.filter((e) => wound(e) === most);
    return worst.length === 1
      ? worst[0]
      : worst[prng.nextInt(0, worst.length - 1)];
  }

  private nearestFighter(tender: Enemy, state: GameState): Enemy | undefined {
    const distance = (e: Enemy) => MathUtils.getDistance(tender.pos, e.pos);
    return state.enemies
      .filter((e) => this.isFighter(tender, e))
      .sort((a, b) => distance(a) - distance(b))[0];
  }

  private inReach(enemy: Enemy, patient: Enemy, los: LineOfSight): boolean {
    return (
      MathUtils.getDistance(enemy.pos, patient.pos) <= TENDER.HEAL_RANGE &&
      los.hasLineOfSight(enemy.pos, patient.pos)
    );
  }

  private canShoot(enemy: Enemy, unit: Unit, los: LineOfSight): boolean {
    return (
      MathUtils.getDistance(enemy.pos, unit.pos) <= enemy.attackRange &&
      los.hasLineOfFire(enemy.pos, unit.pos)
    );
  }

  private approach(params: ThinkParams, to: Enemy["pos"]): void {
    const { enemy, pathfinder } = params;
    const goal = MathUtils.toCellCoord(to);
    const last = enemy.path?.[enemy.path.length - 1];
    if (last?.x === goal.x && last.y === goal.y) return;
    const path = pathfinder.findPath(
      MathUtils.toCellCoord(enemy.pos),
      goal,
      true,
    );
    if (path && path.length > 0) {
      enemy.path = path;
      enemy.targetPos = MathUtils.getCellCenter(path[0], enemy.visualJitter);
    }
  }

  private holdStill(enemy: Enemy): void {
    enemy.path = [];
    enemy.targetPos = undefined;
  }
}
