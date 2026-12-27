import type {
  MapDefinition,
  Cell,
  Vector2,
  Direction,
} from "@src/shared/types";
import { CellType } from "@src/shared/types";
import { PRNG } from "@src/shared/PRNG";
import { GeneratorUtils } from "./GeneratorUtils";

import { GridShipGeneratorBase } from "./GridShipGeneratorBase";

interface PlaceRoomParams {
  rx: number;
  ry: number;
  w: number;
  h: number;
  parentX: number;
  parentY: number;
  dir: Direction;
}

interface CheckRoomParams {
  rx: number;
  ry: number;
  w: number;
  h: number;
  parentX: number;
  parentY: number;
}

export class TreeShipGenerator extends GridShipGeneratorBase {
  private prng: PRNG;
  private frontier: {
    parentX: number;
    parentY: number;
    dir: Direction;
  }[] = [];

  constructor(
    seed: number,
    width: number,
    height: number,
    prngVersion?: number,
  ) {
    super(width, height);
    this.prng = new PRNG(seed, prngVersion);
  }

  private seedFrontierFromSpine(spineCells: { x: number; y: number }[]): void {
    const dirs: { dx: number; dy: number; dir: Direction }[] = [
      { dx: 0, dy: -1, dir: "n" },
      { dx: 0, dy: 1, dir: "s" },
      { dx: 1, dy: 0, dir: "e" },
      { dx: -1, dy: 0, dir: "w" },
    ];
    for (const cell of spineCells) {
      for (const { dx, dy, dir } of dirs) {
        const nx = cell.x + dx;
        const ny = cell.y + dy;
        const inBounds = nx >= 0 && nx < this.width && ny >= 0 && ny < this.height;
        if (inBounds && this.getCell(nx, ny)?.type === CellType.Void) {
          this.frontier.push({ parentX: cell.x, parentY: cell.y, dir });
        }
      }
    }
  }

  private getAlignmentsForDir(params: { dir: Direction; w: number; h: number; parentX: number; parentY: number }): { rx: number; ry: number }[] {
    const { dir, w, h, parentX, parentY } = params;
    const alignments: { rx: number; ry: number }[] = [];
    if (dir === "n") {
      for (let r = parentX - w + 1; r <= parentX; r++) alignments.push({ rx: r, ry: parentY - h });
    } else if (dir === "s") {
      for (let r = parentX - w + 1; r <= parentX; r++) alignments.push({ rx: r, ry: parentY + 1 });
    } else if (dir === "e") {
      for (let r = parentY - h + 1; r <= parentY; r++) alignments.push({ rx: parentX + 1, ry: r });
    } else if (dir === "w") {
      for (let r = parentY - h + 1; r <= parentY; r++) alignments.push({ rx: parentX - w, ry: r });
    }
    return alignments;
  }

  private tryPlaceRoomFromFrontier(parentX: number, parentY: number, dir: Direction): void {
    const attempts = [{ w: 2, h: 2 }, { w: 2, h: 1 }, { w: 1, h: 2 }, { w: 1, h: 1 }];
    for (const { w, h } of attempts) {
      const alignments = this.getAlignmentsForDir({ dir, w, h, parentX, parentY });
      this.prng.shuffle(alignments);
      for (const { rx, ry } of alignments) {
        if (!this.checkProposedRoomForCollisionsAndCycles({ rx, ry, w, h, parentX, parentY })) {
          this.placeRoom({ rx, ry, w, h, parentX, parentY, dir });
          return;
        }
      }
    }
  }

  private growRoomTrees(): void {
    while (this.frontier.length > 0) {
      const idx = this.prng.nextInt(0, this.frontier.length - 1);
      const { parentX, parentY, dir } = this.frontier[idx];
      this.frontier.splice(idx, 1);
      if (this.prng.next() > 0.4) continue;
      this.tryPlaceRoomFromFrontier(parentX, parentY, dir);
    }
  }



  public generate(
    spawnPointCount: number = 1,
  ): MapDefinition {
    this.placementValidator.clear();
    this.reset();

    const spineCells: { x: number; y: number }[] = [];
    this.generateSkeleton(spineCells);

    this.frontier = [];
    this.seedFrontierFromSpine(spineCells);
    this.growRoomTrees();

    this.placeFeatures(spawnPointCount);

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

    return map;
  }

  protected override reset() {
    super.reset();
    this.frontier = [];
  }

  private placeRoom({ rx, ry, w, h, parentX, parentY, dir }: PlaceRoomParams) {
    const roomId = `room-${rx}-${ry}`;
    for (let y = ry; y < ry + h; y++) {
      for (let x = rx; x < rx + w; x++) {
        this.setFloor(x, y);
        const cell = this.getCell(x, y);
        if (cell) cell.roomId = roomId;
        if (x < rx + w - 1) this.openWall(x, y, "e");
        if (y < ry + h - 1) this.openWall(x, y, "s");
      }
    }
    this.placeDoor(parentX, parentY, dir);

    const possibleOutwardDirs: {
      dx: number;
      dy: number;
      k: "n" | "e" | "s" | "w";
    }[] = [
      { dx: 0, dy: -1, k: "n" },
      { dx: 0, dy: 1, k: "s" },
      { dx: 1, dy: 0, k: "e" },
      { dx: -1, dy: 0, k: "w" },
    ];
    const validDirs = possibleOutwardDirs.filter((d) => {
      const oppositeDir =
        (d.k === "n" && dir === "s") ||
        (d.k === "s" && dir === "n") ||
        (d.k === "w" && dir === "e") ||
        (d.k === "e" && dir === "w");
      return !oppositeDir;
    });
    for (let y = ry; y < ry + h; y++) {
      for (let x = rx; x < rx + w; x++) {
        this.maybeExpandFrontier(x, y, validDirs);
      }
    }
  }

  private maybeExpandFrontier(
    x: number,
    y: number,
    validDirs: { dx: number; dy: number; k: "n" | "e" | "s" | "w" }[],
  ): void {
    for (const d of validDirs) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      const inBounds = nx >= 0 && nx < this.width && ny >= 0 && ny < this.height;
      if (inBounds && this.getCell(nx, ny)?.type === CellType.Void && this.prng.next() < 0.5) {
        this.frontier.push({ parentX: x, parentY: y, dir: d.k });
      }
    }
  }



  protected override placeDoor(x: number, y: number, dir: Direction) {
    const doorId = `door-${this.doors.length}`;
    let segment: Vector2[];
    let orientation: "Horizontal" | "Vertical";
    if (dir === "n") {
      orientation = "Horizontal";
      segment = [
        { x, y },
        { x, y: y - 1 },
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
        { x, y },
        { x: x - 1, y },
      ];
    } else {
      orientation = "Vertical";
      segment = [
        { x, y },
        { x: x + 1, y },
      ];
    }

    this.openWall(x, y, dir);
    this.doors.push({
      id: doorId,
      state: "Closed",
      orientation,
      segment,
      hp: 50,
      maxHp: 50,
      openDuration: 1,
    });
  }

  private ensureMinFloors(): Cell[] {
    const floors = this.cells.filter((c) => c.type === CellType.Floor);
    if (floors.length >= 3) return floors;

    const points = [
      { x: Math.floor(this.width / 2), y: Math.floor(this.height / 2) },
      { x: Math.floor(this.width / 2), y: Math.floor(this.height / 2) - 1 },
      { x: Math.floor(this.width / 2), y: Math.floor(this.height / 2) + 1 },
      { x: Math.floor(this.width / 2) - 1, y: Math.floor(this.height / 2) },
      { x: Math.floor(this.width / 2) + 1, y: Math.floor(this.height / 2) },
    ];
    for (const p of points) {
      if (p.x < 0 || p.x >= this.width || p.y < 0 || p.y >= this.height) continue;
      this.setFloor(p.x, p.y);
      if (p.x === Math.floor(this.width / 2) && p.y === Math.floor(this.height / 2)) continue;
      const dx = p.x - Math.floor(this.width / 2);
      const dy = p.y - Math.floor(this.height / 2);
      if (dx > 0) this.openWall(p.x, p.y, "w");
      else if (dx < 0) this.openWall(p.x, p.y, "e");
      else if (dy > 0) this.openWall(p.x, p.y, "n");
      else if (dy < 0) this.openWall(p.x, p.y, "s");
    }
    return this.cells.filter((c) => c.type === CellType.Floor);
  }

  private placeEnemySpawns(floors: Cell[], spawnPointCount: number): void {
    const allRoomsMap = GeneratorUtils.getRoomsInCells(floors, true);
    GeneratorUtils.placeEnemies({
      prng: this.prng,
      placementValidator: this.placementValidator,
      spawnPoints: this.spawnPoints,
      roomsMap: allRoomsMap,
      floors,
      count: spawnPointCount,
    });
  }

  private placeObjectives(floors: Cell[]): void {
    const allRoomsMap = GeneratorUtils.getRoomsInCells(floors, true);
    GeneratorUtils.placeObjectives({
      prng: this.prng,
      placementValidator: this.placementValidator,
      objectives: this.objectives,
      roomsMap: allRoomsMap,
      floors,
      count: 1,
    });
  }

  private placeFeatures(spawnPointCount: number) {
    const floors = this.ensureMinFloors();

    const midX = this.width / 2;
    const midY = this.height / 2;
    const quadrants: Cell[][] = [[], [], [], []];
    const getQuadIdx = (c: { x: number; y: number }) => {
      if (c.x < midX && c.y < midY) return 0;
      if (c.x >= midX && c.y < midY) return 1;
      if (c.x < midX && c.y >= midY) return 2;
      return 3;
    };
    floors.forEach((c) => quadrants[getQuadIdx(c)].push(c));

    const nonEmptyQuads = quadrants
      .map((q, i) => ({ q, i }))
      .filter((o) => o.q.length > 0);
    const squadQuadIdx =
      nonEmptyQuads[this.prng.nextInt(0, nonEmptyQuads.length - 1)].i;
    const squadQuad = quadrants[squadQuadIdx];

    // 1. Squad Spawns
    const squadSpawnInfo = GeneratorUtils.placeSquadSpawns({
      prng: this.prng,
      placementValidator: this.placementValidator,
      squadQuad,
      excludeCorridors: true,
    });
    this.squadSpawn = squadSpawnInfo.squadSpawn;
    this.squadSpawns = squadSpawnInfo.squadSpawns;

    // 2. Extraction Point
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

    // 3. Enemy Spawns
    this.placeEnemySpawns(floors, spawnPointCount);

    // 4. Objectives
    this.placeObjectives(floors);
  }

  private checkProposedRoomForCollisionsAndCycles({ rx, ry, w, h, parentX, parentY }: CheckRoomParams): boolean {
    if (rx < 0 || ry < 0 || rx + w > this.width || ry + h > this.height)
      return true;
    for (let y = ry; y < ry + h; y++) {
      for (let x = rx; x < rx + w; x++) {
        if (this.getCell(x, y)?.type === CellType.Floor) return true;
        const neighbors = [
          { nx: x - 1, ny: y },
          { nx: x + 1, ny: y },
          { nx: x, ny: y - 1 },
          { nx: x, ny: y + 1 },
        ];
        for (const n of neighbors) {
          const neighborCell = this.getCell(n.nx, n.ny);
          if (
            neighborCell?.type === CellType.Floor &&
            (n.nx !== parentX || n.ny !== parentY)
          )
            return true;
        }
      }
    }
    return false;
  }

  private generateSkeleton(spineCells: { x: number; y: number }[]) {
    if (Math.min(this.width, this.height) < 12) {
      this.generateFishbone(spineCells);
      return;
    }
    if (this.prng.next() < 0.6) this.generateFishbone(spineCells);
    else this.generateCross(spineCells);
  }

  private generateFishbone(spineCells: { x: number; y: number }[]) {
    if (this.width >= this.height) this.generateHorizontalFishbone(spineCells);
    else this.generateVerticalFishbone(spineCells);
  }

  private generateHorizontalFishbone(spineCells: { x: number; y: number }[]) {
    const aortaY = Math.floor(this.height / 2) + this.prng.nextInt(-1, 1);
    for (let x = 1; x <= this.width - 2; x++) {
      this.setFloor(x, aortaY);
      const cell = this.getCell(x, aortaY);
      if (cell) cell.roomId = "corridor-aorta-h";
      spineCells.push({ x, y: aortaY });
      if (x > 1) this.openWall(x - 1, aortaY, "e");
    }
    for (let x = 3; x <= this.width - 4; x += 4) {
      if (this.prng.next() < 0.8) {
        const maxLenUp = Math.max(2, Math.floor(this.height / 2) - 2);
        const lenUp = this.prng.nextInt(2, maxLenUp);
        for (let y = 1; y <= lenUp; y++) {
          const targetY = aortaY - y;
          if (targetY < 1) break;
          this.setFloor(x, targetY);
          const cell = this.getCell(x, targetY);
          if (cell) cell.roomId = `corridor-artery-up-${x}`;
          spineCells.push({ x, y: targetY });
          if (y === 1) this.openWall(x, aortaY, "n");
          else this.openWall(x, targetY + 1, "n");
        }
        const maxLenDown = Math.max(2, Math.floor(this.height / 2) - 2);
        const lenDown = this.prng.nextInt(2, maxLenDown);
        for (let y = 1; y <= lenDown; y++) {
          const targetY = aortaY + y;
          if (targetY > this.height - 2) break;
          this.setFloor(x, targetY);
          const cell = this.getCell(x, targetY);
          if (cell) cell.roomId = `corridor-artery-down-${x}`;
          spineCells.push({ x, y: targetY });
          if (y === 1) this.openWall(x, aortaY, "s");
          else this.openWall(x, targetY - 1, "s");
        }
      }
    }
  }

  private generateVerticalFishbone(spineCells: { x: number; y: number }[]) {
    const aortaX = Math.floor(this.width / 2) + this.prng.nextInt(-1, 1);
    for (let y = 1; y <= this.height - 2; y++) {
      this.setFloor(aortaX, y);
      const cell = this.getCell(aortaX, y);
      if (cell) cell.roomId = "corridor-aorta-v";
      spineCells.push({ x: aortaX, y });
      if (y > 1) this.openWall(aortaX, y - 1, "s");
    }
    for (let y = 3; y <= this.height - 4; y += 4) {
      if (this.prng.next() < 0.8) {
        const maxLenLeft = Math.max(2, Math.floor(this.width / 2) - 2);
        const lenLeft = this.prng.nextInt(2, maxLenLeft);
        for (let x = 1; x <= lenLeft; x++) {
          const targetX = aortaX - x;
          if (targetX < 1) break;
          this.setFloor(targetX, y);
          const cell = this.getCell(targetX, y);
          if (cell) cell.roomId = `corridor-artery-left-${y}`;
          spineCells.push({ x: targetX, y });
          if (x === 1) this.openWall(aortaX, y, "w");
          else this.openWall(targetX + 1, y, "w");
        }
        const maxLenRight = Math.max(2, Math.floor(this.width / 2) - 2);
        const lenRight = this.prng.nextInt(2, maxLenRight);
        for (let x = 1; x <= lenRight; x++) {
          const targetX = aortaX + x;
          if (targetX > this.width - 2) break;
          this.setFloor(targetX, y);
          const cell = this.getCell(targetX, y);
          if (cell) cell.roomId = `corridor-artery-right-${y}`;
          spineCells.push({ x: targetX, y });
          if (x === 1) this.openWall(aortaX, y, "e");
          else this.openWall(targetX - 1, y, "e");
        }
      }
    }
  }

  private generateCrossVerticalArteries(
    spineCells: { x: number; y: number }[],
    midX: number,
    midY: number,
  ): void {
    for (let x = 2; x < this.width - 2; x += 4) {
      if (Math.abs(x - midX) < 3) continue;
      if (this.prng.next() < 0.7) {
        const maxLenUp = Math.max(2, Math.floor(this.height / 4) + 2);
        const lenUp = this.prng.nextInt(2, maxLenUp);
        for (let y = 1; y <= lenUp; y++) {
          const targetY = midY - y;
          if (targetY < 1) break;
          if (this.getCell(x, targetY)?.type === CellType.Floor) break;
          this.setFloor(x, targetY);
          const cell = this.getCell(x, targetY);
          if (cell) cell.roomId = `corridor-artery-up-${x}`;
          spineCells.push({ x, y: targetY });
          if (y === 1) this.openWall(x, midY, "n");
          else this.openWall(x, targetY + 1, "n");
        }
        const maxLenDown = Math.max(2, Math.floor(this.height / 4) + 2);
        const lenDown = this.prng.nextInt(2, maxLenDown);
        for (let y = 1; y <= lenDown; y++) {
          const targetY = midY + y;
          if (targetY > this.height - 2) break;
          if (this.getCell(x, targetY)?.type === CellType.Floor) break;
          this.setFloor(x, targetY);
          const cell = this.getCell(x, targetY);
          if (cell) cell.roomId = `corridor-artery-down-${x}`;
          spineCells.push({ x, y: targetY });
          if (y === 1) this.openWall(x, midY, "s");
          else this.openWall(x, targetY - 1, "s");
        }
      }
    }
  }

  private generateCrossHorizontalArteries(
    spineCells: { x: number; y: number }[],
    midX: number,
    midY: number,
  ): void {
    for (let y = 2; y < this.height - 2; y += 4) {
      if (Math.abs(y - midY) < 3) continue;
      if (this.prng.next() < 0.7) {
        const maxLenLeft = Math.max(2, Math.floor(this.width / 4) + 2);
        const lenLeft = this.prng.nextInt(2, maxLenLeft);
        for (let x = 1; x <= lenLeft; x++) {
          const targetX = midX - x;
          if (targetX < 1) break;
          if (this.getCell(targetX, y)?.type === CellType.Floor) break;
          this.setFloor(targetX, y);
          const cell = this.getCell(targetX, y);
          if (cell) cell.roomId = `corridor-artery-left-${y}`;
          spineCells.push({ x: targetX, y });
          if (x === 1) this.openWall(midX, y, "w");
          else this.openWall(targetX + 1, y, "w");
        }
        const maxLenRight = Math.max(2, Math.floor(this.width / 4) + 2);
        const lenRight = this.prng.nextInt(2, maxLenRight);
        for (let x = 1; x <= lenRight; x++) {
          const targetX = midX + x;
          if (targetX > this.width - 2) break;
          if (this.getCell(targetX, y)?.type === CellType.Floor) break;
          this.setFloor(targetX, y);
          const cell = this.getCell(targetX, y);
          if (cell) cell.roomId = `corridor-artery-right-${y}`;
          spineCells.push({ x: targetX, y });
          if (x === 1) this.openWall(midX, y, "e");
          else this.openWall(targetX - 1, y, "e");
        }
      }
    }
  }

  private generateCross(spineCells: { x: number; y: number }[]) {
    const midX = Math.floor(this.width / 2) + this.prng.nextInt(-1, 1);
    const midY = Math.floor(this.height / 2) + this.prng.nextInt(-1, 1);
    for (let x = 1; x < this.width - 1; x++) {
      this.setFloor(x, midY);
      const cell = this.getCell(x, midY);
      if (cell) cell.roomId = "corridor-aorta-h";
      spineCells.push({ x, y: midY });
      if (x > 1) this.openWall(x - 1, midY, "e");
    }
    for (let y = 1; y < this.height - 1; y++) {
      if (y === midY) continue;
      this.setFloor(midX, y);
      const cell = this.getCell(midX, y);
      if (cell) cell.roomId = "corridor-aorta-v";
      spineCells.push({ x: midX, y });
      if (y === midY - 1) this.openWall(midX, y, "s");
      else if (y === midY + 1) this.openWall(midX, y, "n");
      else if (y < midY) this.openWall(midX, y, "s");
      else this.openWall(midX, y, "n");
    }
    this.generateCrossVerticalArteries(spineCells, midX, midY);
    this.generateCrossHorizontalArteries(spineCells, midX, midY);
  }
}
