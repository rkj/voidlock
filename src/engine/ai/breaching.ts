import type { Enemy } from "@src/shared/types";

/**
 * Whether a shut door in this alien's way is something to break rather than
 * open: it is hunting someone and has recovered from the last one.
 */
export function wantsToBreach(enemy: Enemy, t: number): boolean {
  if (enemy.breach) return true;
  const mind = enemy.breacher;
  return !!mind?.quarry && t >= (mind.readyAt ?? 0);
}
