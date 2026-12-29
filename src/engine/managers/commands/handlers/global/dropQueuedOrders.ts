import type { Unit } from "@src/shared/types";
import { CommandType } from "@src/shared/types";

/**
 * The unit as a new order finds it: nothing queued. A queued RESUME_AI means
 * the order being replaced was to end with the AI back in control, so the new
 * one must too (voidlock-ttk6v). Replacing Overwatch also leaves its temporary
 * AI override behind. A new standing order can still disable AI itself.
 */
export function dropQueuedOrders(unit: Unit): Unit {
  const resumes =
    unit.activeCommand?.type === CommandType.OVERWATCH_POINT ||
    (unit.commandQueue ?? []).some((c) => c.type === CommandType.RESUME_AI);
  return {
    ...unit,
    commandQueue: [],
    aiEnabled: resumes ? true : unit.aiEnabled,
  };
}
