/**
 * What happened during a mission, for the balance reports: how far the
 * objectives got, who died on the way out and what the Director spawned.
 */
import { EnemyType, UnitState } from "@src/shared/types";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { isCellVisible } from "@src/shared/VisibilityUtils";
import type { GameState, Objective, Unit } from "@src/shared/types";

/** Simulated seconds at which the living enemies are counted. */
export const ALIVE_AT_SECONDS = [30, 60, 90, 120] as const;

/** The furthest a mission got: an objective is secured once done or in hand. */
export type Progress = "none" | "some" | "all";

export interface TraceData {
  progress: Progress;
  /** Marines who died after every objective was first secured. */
  deadOnWalk: number;
  /** Living enemies at ALIVE_AT_SECONDS; null once the mission was over. */
  aliveAt: (number | null)[];
  /** Enemies that appeared, by type, and when the first of each did. */
  spawned: Record<string, number>;
  firstSpawnMs: Record<string, number>;
  /** When the VIP was freed; null when never. */
  vipRescuedMs: number | null;
  /** The VIP died without ever being freed. */
  vipDiedBeforeRescue: boolean;
  /** First time each recoverable item left the floor, by objective id. */
  pickupMs: Record<string, number>;
  /** When each carried item was taken out, by objective id. */
  deliveryMs: Record<string, number>;
  hiveKilledMs: number | null;
  /** When the squad first saw a hive, and when one was first hurt. */
  firstEnemySeenMs: number | null;
  hiveSeenMs: number | null;
  hiveHurtMs: number | null;
}

const alive = (u: Unit) => u.hp > 0 && u.state !== UnitState.Dead;

function isSecured(objective: Objective, state: GameState): boolean {
  if (objective.state === "Completed") return true;
  if (objective.kind === "Escort") {
    return state.units.some(
      (u) => u.archetypeId === "vip" && alive(u) && !u.awaitingRescue,
    );
  }
  return state.units.some(
    (u) => alive(u) && u.carriedObjectiveId === objective.id,
  );
}

const deadMarines = (state: GameState) =>
  state.units.filter(
    (u) => u.archetypeId !== "vip" && u.state === UnitState.Dead,
  ).length;

export class MissionTrace {
  private progress: Progress = "none";
  private deadAtWalk: number | null = null;
  private aliveAt: (number | null)[] = ALIVE_AT_SECONDS.map(() => null);
  private seen = new Set<string>();
  private spawned: Record<string, number> = {};
  private firstSpawnMs: Record<string, number> = {};
  private vipRescuedMs: number | null = null;
  private pickupMs: Record<string, number> = {};
  private deliveryMs: Record<string, number> = {};
  private hiveKilledMs: number | null = null;
  private firstEnemySeenMs: number | null = null;
  private hiveSeenMs: number | null = null;
  private hiveHurtMs: number | null = null;

  /** Call with the engine's own state after every tick. */
  public observe(state: GameState): void {
    for (const enemy of state.enemies) {
      if (this.seen.has(enemy.id)) continue;
      this.seen.add(enemy.id);
      this.spawned[enemy.type] = (this.spawned[enemy.type] ?? 0) + 1;
      this.firstSpawnMs[enemy.type] ??= state.t;
    }
    this.observeObjectives(state);
    this.observeEnemyContact(state);
    ALIVE_AT_SECONDS.forEach((seconds, i) => {
      if (this.aliveAt[i] !== null || state.t < seconds * 1000) return;
      this.aliveAt[i] = state.enemies.filter((e) => e.hp > 0).length;
    });
    if (this.progress === "all") return;
    const secured = state.objectives.filter((o) => isSecured(o, state)).length;
    if (secured === state.objectives.length) {
      this.progress = "all";
      this.deadAtWalk = deadMarines(state);
    } else if (secured > 0) {
      this.progress = "some";
    }
  }

  private observeEnemyContact(state: GameState): void {
    for (const enemy of state.enemies) {
      const hive = enemy.type === EnemyType.Hive;
      if (hive && enemy.hp < enemy.maxHp) this.hiveHurtMs ??= state.t;
      const needFirstSighting = this.firstEnemySeenMs === null && enemy.hp > 0;
      const needHiveSighting = hive && this.hiveSeenMs === null;
      if (!needFirstSighting && !needHiveSighting) continue;
      const { x, y } = MathUtils.toCellCoord(enemy.pos);
      if (!isCellVisible(state, x, y)) continue;
      if (needFirstSighting) this.firstEnemySeenMs = state.t;
      if (needHiveSighting) this.hiveSeenMs = state.t;
    }
  }

  private observeObjectives(state: GameState): void {
    const vip = state.units.find((u) => u.archetypeId === "vip");
    if (vip && alive(vip) && !vip.awaitingRescue) {
      this.vipRescuedMs ??= state.t;
    }
    for (const o of state.objectives) {
      const done = o.state === "Completed";
      if (o.kind === "Kill" && done) this.hiveKilledMs ??= state.t;
      if (o.kind !== "Recover") continue;
      const carried = state.units.some((u) => u.carriedObjectiveId === o.id);
      if (done || carried) this.pickupMs[o.id] ??= state.t;
      if (done && o.carryRequired) this.deliveryMs[o.id] ??= state.t;
    }
  }

  public data(state: GameState | null): TraceData {
    return {
      progress: this.progress,
      deadOnWalk:
        state && this.deadAtWalk !== null
          ? deadMarines(state) - this.deadAtWalk
          : 0,
      aliveAt: this.aliveAt,
      spawned: this.spawned,
      firstSpawnMs: this.firstSpawnMs,
      vipRescuedMs: this.vipRescuedMs,
      vipDiedBeforeRescue:
        this.vipRescuedMs === null &&
        !!state?.units.some(
          (u) => u.archetypeId === "vip" && u.state === UnitState.Dead,
        ),
      pickupMs: this.pickupMs,
      deliveryMs: this.deliveryMs,
      hiveKilledMs: this.hiveKilledMs,
      firstEnemySeenMs: this.firstEnemySeenMs,
      hiveSeenMs: this.hiveSeenMs,
      hiveHurtMs: this.hiveHurtMs,
    };
  }
}
