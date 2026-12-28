import type { Vector2, Door} from "@src/shared/types";
import { CellType, BoundaryType } from "@src/shared/types";
import type { Graph } from "./Graph";

export class Pathfinder {
  constructor(
    private graph: Graph,
    private doors: Map<string, Door>,
  ) {}

  /**
   * Finds a path between two points on the grid using Breadth-First Search (BFS).
   *
   * The algorithm respects:
   * 1. Cell type (must be Floor).
   * 2. Boundaries (must not be a wall).
   * 3. Doors:
   *    - If allowClosedDoors is false: Only Open or Destroyed doors are traversable.
   *    - If allowClosedDoors is true: Any non-Locked door is traversable (used for intent-based pathing).
   *    - If canUnlock is also true: Locked doors are traversable too (soldiers
   *      unlock a door by standing next to it, see DoorManager).
   *
   * @param start Starting coordinates
   * @param end Target coordinates
   * @param allowClosedDoors Whether to consider closed (but unlocked) doors as walkable
   * @param canUnlock Whether the mover opens locked doors it stands next to
   * @returns Array of coordinates representing the path (excluding start), or null if no path exists.
   */
  findPath(
    start: Vector2,
    end: Vector2,
    allowClosedDoors: boolean = false,
    canUnlock: boolean = false,
  ): Vector2[] | null {
    if (!this.isInBounds(end.x, end.y)) {
      return null;
    }
    if (this.graph.cells[end.y][end.x].type !== CellType.Floor) {
      return null;
    }

    const queue: Vector2[] = [];
    const visited: Set<string> = new Set();
    const parent: Map<string, Vector2> = new Map();

    queue.push(start);
    visited.add(`${start.x},${start.y}`);

    const directions = [
      { dx: 0, dy: 1 }, // Down
      { dx: 0, dy: -1 }, // Up
      { dx: 1, dy: 0 }, // Right
      { dx: -1, dy: 0 }, // Left
    ];

    let head = 0;
    while (head < queue.length) {
      const current = queue[head++];

      if (current.x === end.x && current.y === end.y) {
        return this.reconstructPath(parent, start, end);
      }

      for (const dir of directions) {
        const neighbor = { x: current.x + dir.dx, y: current.y + dir.dy };
        const neighborKey = `${neighbor.x},${neighbor.y}`;

        if (!this.isInBounds(neighbor.x, neighbor.y)) continue;
        if (this.graph.cells[neighbor.y][neighbor.x].type !== CellType.Floor) continue;
        if (visited.has(neighborKey)) continue;

        const boundary = this.graph.getBoundary(
          current.x,
          current.y,
          neighbor.x,
          neighbor.y,
        );
        if (!boundary) continue;

        if (!this.canTraverseBoundary(boundary, allowClosedDoors, canUnlock)) continue;

        visited.add(neighborKey);
        parent.set(neighborKey, current);
        queue.push(neighbor);
      }
    }

    return null; // No path found
  }

  /**
   * Walking steps from the nearest of `starts` to every cell a soldier can
   * reach, keyed "x,y". Soldiers open and unlock doors, so no door blocks.
   */
  walkingSteps(starts: Vector2[]): Map<string, number> {
    const steps = new Map<string, number>();
    const queue: Vector2[] = [];
    for (const { x, y } of starts) {
      if (!this.isInBounds(x, y)) continue;
      steps.set(`${x},${y}`, 0);
      queue.push({ x, y });
    }
    for (let head = 0; head < queue.length; head++) {
      const { x, y } = queue[head];
      const next = (steps.get(`${x},${y}`) ?? 0) + 1;
      for (const [nx, ny] of [[x, y + 1], [x, y - 1], [x + 1, y], [x - 1, y]]) {
        if (!this.isInBounds(nx, ny) || steps.has(`${nx},${ny}`)) continue;
        if (this.graph.cells[ny][nx].type !== CellType.Floor) continue;
        const boundary = this.graph.getBoundary(x, y, nx, ny);
        if (!boundary || !this.canTraverseBoundary(boundary, true, true)) {
          continue;
        }
        steps.set(`${nx},${ny}`, next);
        queue.push({ x: nx, y: ny });
      }
    }
    return steps;
  }

  private isInBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.graph.width && y >= 0 && y < this.graph.height;
  }

  private canTraverseBoundary(
    boundary: { type: BoundaryType; doorId?: string },
    allowClosedDoors: boolean,
    canUnlock: boolean,
  ): boolean {
    if (!boundary.doorId) {
      return boundary.type === BoundaryType.Open;
    }
    const door = this.doors.get(boundary.doorId);
    if (!door) return boundary.type === BoundaryType.Open;
    if (allowClosedDoors) return canUnlock || door.state !== "Locked";
    return door.state === "Open" || door.state === "Destroyed";
  }

  private reconstructPath(
    parent: Map<string, Vector2>,
    start: Vector2,
    end: Vector2,
  ): Vector2[] {
    const path: Vector2[] = [];
    let current: Vector2 | undefined = end;
    while (current && !(current.x === start.x && current.y === start.y)) {
      path.push(current);
      current = parent.get(`${current.x},${current.y}`);
    }
    return path.reverse();
  }
}
