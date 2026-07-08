import type {
  MapDefinition,
  Cell,
  Door,
  SpawnPoint,
  ObjectiveDefinition,
  Vector2,
  WallDefinition,
  Direction,
} from "../../shared/types";
import { CellType } from "../../shared/types";
import { PlacementValidator } from "./PlacementValidator";

export abstract class GridShipGeneratorBase {
  protected width: number;
  protected height: number;
  protected cells: Cell[] = [];
  protected walls: Set<string> = new Set();
  protected doors: Door[] = [];
  protected spawnPoints: SpawnPoint[] = [];
  protected squadSpawn?: Vector2;
  protected squadSpawns?: Vector2[];
  protected objectives: ObjectiveDefinition[] = [];
  protected extraction?: Vector2;
  protected placementValidator: PlacementValidator = new PlacementValidator();

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  protected getBoundaryKey(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): string {
    const p1 = `${x1},${y1}`;
    const p2 = `${x2},${y2}`;
    return [p1, p2].sort().join("--");
  }

  protected setFloor(x: number, y: number) {
    const cell = this.getCell(x, y);
    if (cell) cell.type = CellType.Floor;
  }

  protected getCell(x: number, y: number): Cell | undefined {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return undefined;
    return this.cells[y * this.width + x];
  }

  protected openWall(x: number, y: number, dir: Direction) {
    let nx = x,
      ny = y;
    if (dir === "n") ny--;
    else if (dir === "e") nx++;
    else if (dir === "s") ny++;
    else if (dir === "w") nx--;
    this.walls.delete(this.getBoundaryKey(x, y, nx, ny));
  }

  protected placeDoor(x: number, y: number, dir: Direction) {
    const doorId = `door-${this.doors.length}`;
    let segment: Vector2[];
    let orientation: "Horizontal" | "Vertical";
    if (dir === "n") {
      orientation = "Horizontal";
      segment = [
        { x, y: y - 1 },
        { x, y },
      ];
    } else if (dir === "s") {
      orientation = "Horizontal";
      segment = [
        { x, y },
        { x, y: y + 1 },
      ];
    } else if (dir === "w") {
      orientation = "Vertical";
      segment = [
        { x: x - 1, y },
        { x, y },
      ];
    } else {
      orientation = "Vertical";
      segment = [
        { x, y },
        { x: x + 1, y },
      ];
    }
    this.doors.push({
      id: doorId,
      segment,
      orientation,
      state: "Closed",
      hp: 50,
      maxHp: 50,
      openDuration: 1,
    });
  }

  protected buildWallDefinitions(): WallDefinition[] {
    const mapWalls: WallDefinition[] = [];
    this.walls.forEach((key) => {
      const parts = key.split("--").map((p) => p.split(",").map(Number));
      const c1 = { x: parts[0][0], y: parts[0][1] };
      const c2 = { x: parts[1][0], y: parts[1][1] };
      if (c1.x === c2.x) {
        const maxY = Math.max(c1.y, c2.y);
        mapWalls.push({ p1: { x: c1.x, y: maxY }, p2: { x: c1.x + 1, y: maxY } });
      } else {
        const maxX = Math.max(c1.x, c2.x);
        mapWalls.push({ p1: { x: maxX, y: c1.y }, p2: { x: maxX, y: c1.y + 1 } });
      }
    });
    return mapWalls;
  }

  protected reset() {
    this.cells = [];
    this.walls.clear();
    this.doors = [];
    this.spawnPoints = [];
    this.objectives = [];
    this.extraction = undefined;
    this.squadSpawn = undefined;
    this.squadSpawns = undefined;
    this.placementValidator.clear();

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        this.cells.push({
          x,
          y,
          type: CellType.Void,
        });
        // Initialize walls
        this.walls.add(this.getBoundaryKey(x, y, x + 1, y));
        this.walls.add(this.getBoundaryKey(x, y, x, y + 1));
        if (x === 0) this.walls.add(this.getBoundaryKey(-1, y, 0, y));
        if (y === 0) this.walls.add(this.getBoundaryKey(x, -1, x, 0));
      }
    }
  }

  public abstract generate(
    spawnPointCount: number,
    bonusLootCount: number,
  ): MapDefinition;
}
