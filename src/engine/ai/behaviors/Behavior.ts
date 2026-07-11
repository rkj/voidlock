import type { GameState, Unit, Door, AIPlan } from "../../../shared/types";
import type { BehaviorContext } from "../../interfaces/AIContext";
import type { PRNG } from "../../../shared/PRNG";
import type { IDirector } from "../../interfaces/IDirector";

export interface BehaviorResult {
  unit: Unit;
  handled: boolean;
}

export interface BehaviorEvalParams<TContext extends BehaviorContext = BehaviorContext> {
  unit: Unit;
  state: GameState;
  dt: number;
  doors: Map<string, Door>;
  prng: PRNG;
  context: TContext;
  director?: IDirector;
}

export interface Behavior<TContext extends BehaviorContext = BehaviorContext> {
  readonly name: string;
  readonly priority: number;
  ownsPlan(plan: AIPlan): boolean;
  evaluate(params: BehaviorEvalParams<TContext>): BehaviorResult;
}
