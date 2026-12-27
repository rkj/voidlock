import type { Door, Grid, Vector2 } from "@src/shared/types";
import type { ThinkParams } from "./EnemyAI";
import { LURKER } from "@src/engine/config/GameConstants";
import { MathUtils } from "@src/shared/utils/MathUtils";

const STEPS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

const key = (c: Vector2) => `${c.x},${c.y}`;

/**
 * Walking distance from `start` to every cell an alien can reach without going
 * through the `barred` door.
 */
function distances(
  grid: Grid,
  start: Vector2,
  doors: Map<string, Door>,
  barred?: Door,
): Map<string, number> {
  const found = new Map([[key(start), 0]]);
  const queue = [start];
  const crosses = (a: Vector2, b: Vector2) =>
    barred !== undefined &&
    barred.segment.some((c) => key(c) === key(a)) &&
    barred.segment.some((c) => key(c) === key(b));

  for (let head = 0; head < queue.length; head++) {
    const from = queue[head];
    const steps = found.get(key(from)) ?? 0;
    if (steps >= LURKER.SEARCH_STEPS) continue;
    for (const d of STEPS) {
      const to = { x: from.x + d.x, y: from.y + d.y };
      if (found.has(key(to)) || crosses(from, to)) continue;
      const open = grid.canMove({
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        doors,
        allowClosedDoors: true,
      });
      if (!open) continue;
      found.set(key(to), steps + 1);
      queue.push(to);
    }
  }
  return found;
}

/** True when a wall, not a door, lies between the two cells. */
function isWall(
  grid: Grid,
  doors: Map<string, Door>,
  from: Vector2,
  d: Vector2,
): boolean {
  return !grid.canMove({
    fromX: from.x,
    fromY: from.y,
    toX: from.x + d.x,
    toY: from.y + d.y,
    doors,
    allowClosedDoors: true,
    canUnlock: true,
  });
}

/**
 * Cells one step back from a shut door, on the side the Lurker can reach
 * without opening it.
 */
function behindDoors(
  grid: Grid,
  start: Vector2,
  doors: Map<string, Door>,
  inDoorway: Set<string>,
): { cell: Vector2; steps: number }[] {
  const spots: { cell: Vector2; steps: number }[] = [];
  for (const door of doors.values()) {
    if (door.state !== "Closed" && door.state !== "Locked") continue;
    if (door.segment.length !== 2) continue;
    const reach = distances(grid, start, doors, door);
    door.segment.forEach((threshold, side) => {
      const beyond = door.segment[1 - side];
      const straight = {
        x: 2 * threshold.x - beyond.x,
        y: 2 * threshold.y - beyond.y,
      };
      const around = [
        straight,
        ...STEPS.map((d) => ({ x: threshold.x + d.x, y: threshold.y + d.y })),
      ];
      const cell = around.find(
        (c) =>
          !inDoorway.has(key(c)) &&
          reach.has(key(c)) &&
          grid.canMove({
            fromX: threshold.x,
            fromY: threshold.y,
            toX: c.x,
            toY: c.y,
            doors,
            allowClosedDoors: false,
          }),
      );
      if (cell) spots.push({ cell, steps: reach.get(key(cell)) ?? 0 });
    });
  }
  return spots;
}

/** Cells with a wall on one side and another across the corner. */
function corners(
  grid: Grid,
  start: Vector2,
  doors: Map<string, Door>,
  inDoorway: Set<string>,
): { cell: Vector2; steps: number }[] {
  const [east, west, south, north] = STEPS;
  return [...distances(grid, start, doors)]
    .map(([id, steps]) => {
      const [x, y] = id.split(",").map(Number);
      return { cell: { x, y }, steps };
    })
    .filter(
      ({ cell }) =>
        !inDoorway.has(key(cell)) &&
        (isWall(grid, doors, cell, east) || isWall(grid, doors, cell, west)) &&
        (isWall(grid, doors, cell, north) || isWall(grid, doors, cell, south)),
    );
}

/**
 * Where a Lurker should wait: behind a shut door if it can, otherwise in a
 * corner, one of the three nearest chosen by the engine PRNG. Cells another
 * alien stands on or has reserved are left alone.
 */
export function findAmbushCell(
  params: ThinkParams,
  { prefer, leave }: { prefer?: Vector2; leave?: Vector2 } = {},
): Vector2 | undefined {
  const { enemy, state, grid, prng } = params;
  const doors = params.doors ?? new Map<string, Door>();
  const start = MathUtils.toCellCoord(enemy.pos);

  const taken = new Set<string>();
  for (const other of state.enemies) {
    if (other.id === enemy.id || other.hp <= 0) continue;
    taken.add(key(MathUtils.toCellCoord(other.pos)));
    if (other.ambush) taken.add(key(other.ambush.cell));
  }
  if (leave) taken.add(key(leave));

  const inDoorway = new Set<string>();
  for (const door of doors.values()) {
    if (door.state === "Destroyed" || door.state === "Open") continue;
    door.segment.forEach((c) => inDoorway.add(key(c)));
  }

  if (prefer && !taken.has(key(prefer))) {
    if (distances(grid, start, doors).has(key(prefer))) return prefer;
  }

  let spots = behindDoors(grid, start, doors, inDoorway).filter(
    (s) => !taken.has(key(s.cell)),
  );
  if (spots.length === 0) {
    spots = corners(grid, start, doors, inDoorway).filter(
      (s) => !taken.has(key(s.cell)),
    );
  }
  if (spots.length === 0) return undefined;

  spots.sort(
    (a, b) => a.steps - b.steps || a.cell.y - b.cell.y || a.cell.x - b.cell.x,
  );
  const nearest = spots.slice(0, 3);
  return nearest[prng.nextInt(0, nearest.length - 1)].cell;
}
