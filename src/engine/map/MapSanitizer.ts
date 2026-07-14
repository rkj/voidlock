import type {
  MapDefinition,
  WallDefinition,
  BoundaryDefinition} from "@src/shared/types";
import {
  CellType,
  BoundaryType
} from "@src/shared/types";
import type { Direction } from "@src/engine/Graph";
import { Graph } from "@src/engine/Graph";

const DIRS: { dx: number; dy: number; d: Direction }[] = [
  { dx: 0, dy: -1, d: "n" },
  { dx: 1, dy: 0, d: "e" },
  { dx: 0, dy: 1, d: "s" },
  { dx: -1, dy: 0, d: "w" },
];

function computeReachable(graph: Graph, map: MapDefinition): Set<string> {
  const { width, height, spawnPoints, squadSpawn, squadSpawns } = map;
  const reachable = new Set<string>();
  const queue: { x: number; y: number }[] = [];

  const addSeed = (pos?: { x: number; y: number }) => {
    if (!pos) return;
    const x = Math.floor(pos.x);
    const y = Math.floor(pos.y);
    // Boundary check for seeds
    if (x >= 0 && x < width && y >= 0 && y < height) {
      const key = `${x},${y}`;
      if (!reachable.has(key)) {
        reachable.add(key);
        queue.push({ x, y });
      }
    }
  };

  if (spawnPoints) {
    for (const sp of spawnPoints) {
      addSeed(sp.pos);
    }
  }

  addSeed(squadSpawn);

  if (squadSpawns) {
    for (const sp of squadSpawns) {
      addSeed(sp);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const { x, y } = queue[head++];
    const cell = graph.cells[y][x];
    if (cell.type !== CellType.Floor) continue;
    for (const { dx, dy, d } of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const boundary = cell.edges[d];
      if (!boundary) continue;
      const isTraversable = boundary.type === BoundaryType.Open || boundary.type === BoundaryType.Door;
      if (!isTraversable) continue;
      const nKey = `${nx},${ny}`;
      if (reachable.has(nKey)) continue;
      const nCell = graph.cells[ny][nx];
      if (nCell.type === CellType.Floor) {
        reachable.add(nKey);
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return reachable;
}

function rebuildWalls(graph: Graph, reachable: Set<string>): { walls: WallDefinition[]; boundaries: BoundaryDefinition[] } {
  const newWalls: WallDefinition[] = [];
  const newBoundaries: BoundaryDefinition[] = [];

  for (const b of graph.getAllBoundaries()) {
    const isC1Reachable = reachable.has(`${b.x1},${b.y1}`);
    const isC2Reachable = reachable.has(`${b.x2},${b.y2}`);
    let shouldBeWall = b.type === BoundaryType.Wall;
    if (isC1Reachable !== isC2Reachable) shouldBeWall = true;

    const isDoor = b.type === BoundaryType.Door;
    const isValidDoor = isDoor && isC1Reachable && isC2Reachable;

    if (shouldBeWall && !isValidDoor) {
      const seg = b.getVisualSegment();
      newWalls.push({ p1: seg.p1, p2: seg.p2 });
    }

    newBoundaries.push({
      x1: b.x1,
      y1: b.y1,
      x2: b.x2,
      y2: b.y2,
      type: isValidDoor ? BoundaryType.Door : shouldBeWall ? BoundaryType.Wall : BoundaryType.Open,
      doorId: isValidDoor ? b.doorId : undefined,
    });
  }
  return { walls: newWalls, boundaries: newBoundaries };
}

export class MapSanitizer {
  public static sanitize(map: MapDefinition): void {
    const graph = new Graph(map);

    // 1. Identify all reachable Floor cells from Seeds (squad spawns + enemy spawns)
    const reachable = computeReachable(graph, map);

    // 2. Filter unreachable and Omit Void cells
    map.cells = map.cells.filter((cellDef) => {
      const key = `${cellDef.x},${cellDef.y}`;
      if (reachable.has(key)) {
        cellDef.type = CellType.Floor;
        return true;
      }
      return false;
    });

    // 3. Re-build map.walls from Graph (ensuring unreachable cells are walled off)
    const { walls: newWalls, boundaries: newBoundaries } = rebuildWalls(graph, reachable);
    map.walls = newWalls;
    if (map.boundaries) {
      map.boundaries = newBoundaries;
    }

    // 4. Remove Doors connected to Void
    if (map.doors) {
      map.doors = map.doors.filter((door) => {
        if (door.segment.length !== 2) return false;
        const [s1, s2] = door.segment;
        return reachable.has(`${s1.x},${s1.y}`) && reachable.has(`${s2.x},${s2.y}`);
      });
    }

    // 5. Clean up features whose cells were removed / made unreachable
    const isReachable = (pos?: { x: number; y: number }): boolean => {
      if (!pos) return false;
      return reachable.has(`${Math.floor(pos.x)},${Math.floor(pos.y)}`);
    };

    if (map.squadSpawn && !isReachable(map.squadSpawn)) {
      map.squadSpawn = undefined;
    }

    if (map.squadSpawns) {
      map.squadSpawns = map.squadSpawns.filter(isReachable);
      if (map.squadSpawns.length === 0) {
        map.squadSpawns = undefined;
      }
    }

    if (map.extraction && !isReachable(map.extraction)) {
      map.extraction = undefined;
    }

    if (map.spawnPoints) {
      map.spawnPoints = map.spawnPoints.filter((sp) => isReachable(sp.pos));
    }

    if (map.objectives) {
      map.objectives = map.objectives.filter((obj) => {
        if (obj.targetCell) {
          return isReachable(obj.targetCell);
        }
        return true;
      });
    }

    if (map.bonusLoot) {
      map.bonusLoot = map.bonusLoot.filter(isReachable);
    }
  }
}
