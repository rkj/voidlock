import type { Door, Grid, Vector2 } from "@src/shared/types";

export const STEPS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

export const cellKey = (c: Vector2) => `${c.x},${c.y}`;

export const parseCellKey = (id: string): Vector2 => {
  const [x, y] = id.split(",").map(Number);
  return { x, y };
};

/**
 * Walking distance from `start` to every cell an alien can reach within
 * `maxSteps`, opening doors on the way but not going through the `barred` one.
 */
export function walkDistances(params: {
  grid: Grid;
  start: Vector2;
  doors: Map<string, Door>;
  maxSteps: number;
  barred?: Door;
}): Map<string, number> {
  const { grid, start, doors, maxSteps, barred } = params;
  const found = new Map([[cellKey(start), 0]]);
  const queue = [start];
  const crosses = (a: Vector2, b: Vector2) =>
    barred !== undefined &&
    barred.segment.some((c) => cellKey(c) === cellKey(a)) &&
    barred.segment.some((c) => cellKey(c) === cellKey(b));

  for (let head = 0; head < queue.length; head++) {
    const from = queue[head];
    const steps = found.get(cellKey(from)) ?? 0;
    if (steps >= maxSteps) continue;
    for (const d of STEPS) {
      const to = { x: from.x + d.x, y: from.y + d.y };
      if (found.has(cellKey(to)) || crosses(from, to)) continue;
      const open = grid.canMove({
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        doors,
        allowClosedDoors: true,
      });
      if (!open) continue;
      found.set(cellKey(to), steps + 1);
      queue.push(to);
    }
  }
  return found;
}
