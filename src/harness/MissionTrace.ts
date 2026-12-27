/**
 * What happened during a mission, for the balance reports: how far the
 * objectives got, who died on the way out and what the Director spawned.
 */
import { UnitState } from "@src/shared/types";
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
  /** Enemies that appeared, by type. */
  spawned: Record<string, number>;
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

  /** Call with the engine's own state after every tick. */
  public observe(state: GameState): void {
    for (const enemy of state.enemies) {
      if (this.seen.has(enemy.id)) continue;
      this.seen.add(enemy.id);
      this.spawned[enemy.type] = (this.spawned[enemy.type] ?? 0) + 1;
    }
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

  public data(state: GameState | null): TraceData {
    return {
      progress: this.progress,
      deadOnWalk:
        state && this.deadAtWalk !== null
          ? deadMarines(state) - this.deadAtWalk
          : 0,
      aliveAt: this.aliveAt,
      spawned: this.spawned,
    };
  }
}
