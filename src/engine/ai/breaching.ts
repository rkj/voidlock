import { EnemyType, type Enemy } from "@src/shared/types";

/**
 * Whether a shut door is something for this alien to break rather than open: a
 * Breacher that has recovered from the last one, unless it has nobody to get
 * to. One that has just spawned counts, so that it opens nothing first.
 */
export function wantsToBreach(enemy: Enemy, t: number): boolean {
  if (enemy.type !== EnemyType.Breacher) return false;
  if (enemy.breach) return true;
  return !enemy.breacher?.idle && t >= (enemy.breacher?.readyAt ?? 0);
}
