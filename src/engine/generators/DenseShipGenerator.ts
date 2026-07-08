import type {
  MapDefinition,
  Cell,
  Vector2,
} from "../../shared/types";
import { CellType, BoundaryType } from "../../shared/types";
import { PRNG } from "../../shared/PRNG";
import { MapSanitizer } from "../map/MapSanitizer";
import { Graph } from "../Graph";
import { GeneratorUtils } from "./GeneratorUtils";
import { MathUtils } from "../../shared/utils/MathUtils";
import { GridShipGeneratorBase } from "./GridShipGeneratorBase";

type GenCellType = "Void" | "Corridor" | "Room";

export class DenseShipGenerator extends GridShipGeneratorBase {
  private prng: PRNG;

  // Internal tracking
  private genMap: GenCellType[];
  private roomIds: string[];

  constructor(seed: number, width: number, height: number) {
    super(width, height);
    this.prng = new PRNG(seed);
    this.genMap = new Array(width * height).fill("Void");
    this.roomIds = new Array(width * height).fill("");
  }

  public generate(
    spawnPointCount: number = 2,
    _bonusLootCount: number = 0,
  ): MapDefinition {
    this.placementValidator.clear();
    this.reset();

    // 1. Build Frame (Corridors)
    this.buildFrame();

    // 2. Build Rooms (Depth 1+)
    let placed = true;
    while (placed) {
      placed = this.fillPass();
    }

    // 3. Finalize Map
    this.finalizeCells();
    this.placeEntities(spawnPointCount);

    const map: MapDefinition = {
      width: this.width,
      height: this.height,
      cells: this.cells,
      walls: this.buildWallDefinitions(),
      doors: this.doors,
      spawnPoints: this.spawnPoints,
      squadSpawn: this.squadSpawn,
      squadSpawns: this.squadSpawns,
      extraction: this.extraction,
      objectives: this.objectives,
    };

    MapSanitizer.sanitize(map);
    return map;
  }

  protected override reset() {
    super.reset();
    this.genMap.fill("Void");
    this.roomIds.fill("");
  }

  // --- Debug / Golden Output ---
  private renderDebugCells(graph: Graph, grid: string[][]): void {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const type = this.getGenType(x, y);
        const ex = x * 2 + 1;
        const ey = y * 2 + 1;
        grid[ey][ex] = type === "Corridor" ? "C" : type === "Room" ? "R" : "#";
        this.renderDebugEdges(graph.cells[y][x], grid, ex, ey);
      }
    }
  }

  private renderDebugEdges(cell: { edges: { n?: { type: string; doorId?: string } | null; s?: { type: string; doorId?: string } | null; e?: { type: string; doorId?: string } | null; w?: { type: string; doorId?: string } | null } }, grid: string[][], ex: number, ey: number): void {
    const n = cell.edges.n;
    if (n && n.type !== BoundaryType.Open) grid[ey - 1][ex] = n.doorId ? "=" : "-";
    const s = cell.edges.s;
    if (s && s.type !== BoundaryType.Open) grid[ey + 1][ex] = s.doorId ? "=" : "-";
    const e = cell.edges.e;
    if (e && e.type !== BoundaryType.Open) grid[ey][ex + 1] = e.doorId ? "I" : "|";
    const w = cell.edges.w;
    if (w && w.type !== BoundaryType.Open) grid[ey][ex - 1] = w.doorId ? "I" : "|";
  }

  private renderDebugCorners(grid: string[][], expandedWidth: number, expandedHeight: number): void {
    const vertWall = ["|", "I", "#"];
    const horizWall = ["-", "=", "#"];
    for (let y = 0; y < expandedHeight; y += 2) {
      for (let x = 0; x < expandedWidth; x += 2) {
        if (grid[y][x] !== " ") continue;
        let wallCount = 0;
        if (y > 0 && vertWall.includes(grid[y - 1][x])) wallCount++;
        if (y < expandedHeight - 1 && vertWall.includes(grid[y + 1][x])) wallCount++;
        if (x > 0 && horizWall.includes(grid[y][x - 1])) wallCount++;
        if (x < expandedWidth - 1 && horizWall.includes(grid[y][x + 1])) wallCount++;
        if (wallCount >= 2) grid[y][x] = "+";
      }
    }
  }

  public toDetailedDebugString(): string {
    const map = this.generate();
    const graph = new Graph(map);
    const expandedWidth = this.width * 2 + 1;
    const expandedHeight = this.height * 2 + 1;
    const grid: string[][] = Array.from({ length: expandedHeight }, () =>
      Array(expandedWidth).fill(" "),
    );

    this.renderDebugCells(graph, grid);
    this.renderDebugCorners(grid, expandedWidth, expandedHeight);

    return grid.map((row) => row.join("")).join("\n");
  }

  public toDebugString(): string {
    const symbols: Record<GenCellType, string> = {
      Void: ".",
      Corridor: "C",
      Room: "R",
    };

    let out = "";
    for (let y = 0; y < this.height; y++) {
      let line = "";
      for (let x = 0; x < this.width; x++) {
        line += symbols[this.getGenType(x, y)];
      }
      out += `${line}\n`;
    }
    return out;
  }

  private buildFrame(): Vector2[] {
    const corridors: Vector2[] = [];
    const minHLen = Math.ceil(this.width * 0.75);
    const minVLen = Math.ceil(this.height * 0.75);

    const hSpineY = this.prng.nextInt(2, this.height - 3);
    const hSpineLen = this.prng.nextInt(minHLen, this.width);
    const hSpineX = this.prng.nextInt(0, this.width - hSpineLen);

    const hSpineId = "corridor-h-spine";
    for (let x = hSpineX; x < hSpineX + hSpineLen; x++) {
      this.setGenType(x, hSpineY, "Corridor", hSpineId);
      corridors.push({ x, y: hSpineY });
      if (x > hSpineX) this.openWall(x - 1, hSpineY, "e");
    }

    const vSpineX = this.prng.nextInt(
      Math.max(2, hSpineX),
      Math.min(this.width - 3, hSpineX + hSpineLen - 1),
    );
    const vSpineLen = this.prng.nextInt(minVLen, this.height);
    const vSpineY = this.prng.nextInt(0, this.height - vSpineLen);

    let finalVSpineY = vSpineY;
    if (hSpineY < vSpineY)
      finalVSpineY = Math.max(0, hSpineY - Math.floor(vSpineLen / 2));
    if (hSpineY >= vSpineY + vSpineLen)
      finalVSpineY = Math.min(
        this.height - vSpineLen,
        hSpineY - Math.floor(vSpineLen / 2),
      );

    const vSpineId = "corridor-v-spine";
    for (let y = finalVSpineY; y < finalVSpineY + vSpineLen; y++) {
      this.setGenType(vSpineX, y, "Corridor", vSpineId);
      corridors.push({ x: vSpineX, y });
      if (y > finalVSpineY) this.openWall(vSpineX, y - 1, "s");
    }
    return corridors;
  }

  private tryFillCell(x: number, y: number): boolean {
    if (this.getGenType(x, y) !== "Void") return false;
    const potentialParents = this.getNeighbors(x, y).filter(
      (n) => this.getGenType(n.x, n.y) !== "Void",
    );
    if (potentialParents.length === 0) return false;
    const parent = potentialParents[this.prng.nextInt(0, potentialParents.length - 1)];
    return this.tryPlaceRoom(x, y, parent);
  }

  private fillPass(): boolean {
    let placedAny = false;
    const indices = Array.from({ length: this.width * this.height }, (_, i) => i);
    this.prng.shuffle(indices);

    for (const idx of indices) {
      const x = idx % this.width;
      const y = Math.floor(idx / this.width);
      if (this.tryFillCell(x, y)) placedAny = true;
    }
    return placedAny;
  }

  private tryPlaceRoom(x: number, y: number, parent: Vector2): boolean {
    const shapes = [
      { w: 2, h: 2 },
      { w: 2, h: 1 },
      { w: 1, h: 2 },
      { w: 1, h: 1 },
    ];
    for (const s of shapes) {
      const offsets: Vector2[] = [];
      for (let oy = 0; oy < s.h; oy++) {
        for (let ox = 0; ox < s.w; ox++) offsets.push({ x: -ox, y: -oy });
      }
      this.prng.shuffle(offsets);
      for (const off of offsets) {
        const originX = x + off.x;
        const originY = y + off.y;
        if (this.isValidRoomShape(originX, originY, s.w, s.h)) {
          this.placeRoom({ ox: originX, oy: originY, w: s.w, h: s.h, parent });
          return true;
        }
      }
    }
    return false;
  }

  private isValidRoomShape(
    ox: number,
    oy: number,
    w: number,
    h: number,
  ): boolean {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const cx = ox + dx;
        const cy = oy + dy;
        if (cx < 0 || cx >= this.width || cy < 0 || cy >= this.height)
          return false;
        if (this.getGenType(cx, cy) !== "Void") return false;
      }
    }
    return true;
  }

  private placeRoom({
    ox,
    oy,
    w,
    h,
    parent,
  }: {
    ox: number;
    oy: number;
    w: number;
    h: number;
    parent: Vector2;
  }) {
    const roomId = `room-${ox}-${oy}`;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.setGenType(ox + dx, oy + dy, "Room", roomId);
        if (dx < w - 1) this.openWall(ox + dx, oy + dy, "e");
        if (dy < h - 1) this.openWall(ox + dx, oy + dy, "s");
      }
    }
    let connectionFound = false;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const cx = ox + dx;
        const cy = oy + dy;
        if (this.isAdjacent(parent, { x: cx, y: cy })) {
          this.placeAdjacentDoor(parent.x, parent.y, cx, cy);
          connectionFound = true;
          break;
        }
      }
      if (connectionFound) break;
    }
  }

  private isAdjacent(p1: Vector2, p2: Vector2): boolean {
    return MathUtils.getManhattanDistance(p1, p2) === 1;
  }

  private finalizeCells() {
    for (let i = 0; i < this.width * this.height; i++) {
      if (this.genMap[i] === "Void") {
        this.cells[i].type = CellType.Void;
      } else {
        this.cells[i].type = CellType.Floor;
        if (this.roomIds[i]) this.cells[i].roomId = this.roomIds[i];
      }
    }
  }

  private ensureMinFloors(): Cell[] {
    const floors = this.cells.filter((c) => c.type === CellType.Floor);
    if (floors.length >= 3) return floors;

    const midX = Math.floor(this.width / 2);
    const midY = Math.floor(this.height / 2);
    const points = [
      { x: midX, y: midY },
      { x: midX, y: midY - 1 },
      { x: midX, y: midY + 1 },
      { x: midX - 1, y: midY },
      { x: midX + 1, y: midY },
    ];
    for (const p of points) {
      if (p.x < 0 || p.x >= this.width || p.y < 0 || p.y >= this.height) continue;
      this.setGenType(p.x, p.y, "Room", `room-forced-${p.x}-${p.y}`);
      if (p.x !== midX || p.y !== midY) {
        const dx = p.x - midX;
        const dy = p.y - midY;
        if (dx > 0) this.openWall(p.x, p.y, "w");
        else if (dx < 0) this.openWall(p.x, p.y, "e");
        else if (dy > 0) this.openWall(p.x, p.y, "n");
        else this.openWall(p.x, p.y, "s");
      }
    }
    this.finalizeCells();
    return this.cells.filter((c) => c.type === CellType.Floor);
  }

  private placeEntities(spawnPointCount: number) {
    const floors = this.ensureMinFloors();

    const midX = this.width / 2;
    const midY = this.height / 2;
    const quadrants: Cell[][] = [[], [], [], []];
    floors.forEach((c) => {
      const q = c.x < midX && c.y < midY ? 0 : c.x >= midX && c.y < midY ? 1 : c.x < midX ? 2 : 3;
      quadrants[q].push(c);
    });

    const nonEmptyQuads = quadrants.map((q, i) => ({ q, i })).filter((o) => o.q.length > 0);
    const squadQuadIdx = nonEmptyQuads[this.prng.nextInt(0, nonEmptyQuads.length - 1)].i;
    const squadQuad = quadrants[squadQuadIdx];

    const squadSpawnInfo = GeneratorUtils.placeSquadSpawns({
      prng: this.prng,
      placementValidator: this.placementValidator,
      squadQuad,
      excludeCorridors: true,
    });
    this.squadSpawn = squadSpawnInfo.squadSpawn;
    this.squadSpawns = squadSpawnInfo.squadSpawns;

    const extQuadIdx = GeneratorUtils.findExtQuadIdx({
      squadQuadIdx,
      quadrants,
      nonEmptyQuads,
    });
    this.extraction = GeneratorUtils.placeExtraction({
      prng: this.prng,
      placementValidator: this.placementValidator,
      extQuad: quadrants[extQuadIdx],
      excludeCorridors: true,
    });

    const allRoomsMap = GeneratorUtils.getRoomsInCells(floors, true);
    this.placeEnemySpawns(allRoomsMap, floors, spawnPointCount);
    this.placeObjectives(allRoomsMap, floors);
  }

  private placeEnemySpawns(allRoomsMap: Map<string, Cell[]>, floors: Cell[], spawnPointCount: number): void {
    GeneratorUtils.placeEnemies({
      prng: this.prng,
      placementValidator: this.placementValidator,
      spawnPoints: this.spawnPoints,
      roomsMap: allRoomsMap,
      floors,
      count: spawnPointCount,
    });
  }

  private placeObjectives(allRoomsMap: Map<string, Cell[]>, floors: Cell[]): void {
    GeneratorUtils.placeObjectives({
      prng: this.prng,
      placementValidator: this.placementValidator,
      objectives: this.objectives,
      roomsMap: allRoomsMap,
      floors,
      count: 2,
    });
  }

  private getGenType(x: number, y: number): GenCellType {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return "Void";
    return this.genMap[y * this.width + x];
  }

  private setGenType(x: number, y: number, type: GenCellType, roomId?: string) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
    this.genMap[y * this.width + x] = type;
    if (roomId) this.roomIds[y * this.width + x] = roomId;
  }

  private getNeighbors(x: number, y: number): Vector2[] {
    return [
      { x: x + 1, y },
      { x: x - 1, y },
      { x, y: y + 1 },
      { x, y: y - 1 },
    ].filter(
      (n) => n.x >= 0 && n.x < this.width && n.y >= 0 && n.y < this.height,
    );
  }

  private placeAdjacentDoor(x1: number, y1: number, x2: number, y2: number) {
    const doorId = `door-${this.doors.length}`;
    this.openWall(x1, y1, y2 < y1 ? "n" : y2 > y1 ? "s" : x2 > x1 ? "e" : "w");
    this.doors.push({
      id: doorId,
      segment: [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ],
      orientation: x1 === x2 ? "Horizontal" : "Vertical",
      state: "Closed",
      hp: 100,
      maxHp: 100,
      openDuration: 1,
    });
  }
}
