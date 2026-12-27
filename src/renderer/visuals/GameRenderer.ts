import type {
  GameState,
  UnitStyle,
  OverlayOption,
  Vector2} from "@src/shared/types";
import type { WorldPos, ScreenPos } from "@src/shared/types";
import { asWorldPos, asScreenPos } from "@src/shared/types";
import {
  BoundaryType
} from "@src/shared/types";
import type { RenderLayer } from "./RenderLayer";
import { SharedRendererState } from "./SharedRendererState";
import { MapLayer } from "./MapLayer";
import { MapEntityLayer } from "./MapEntityLayer";
import { EnemyCueLayer } from "./EnemyCueLayer";
import { UnitLayer } from "./UnitLayer";
import { EffectLayer } from "./EffectLayer";
import { OverlayLayer } from "./OverlayLayer";
import { Graph } from "@src/engine/Graph";
import type { ThemeManager } from "@src/renderer/ThemeManager";
import type { AssetManager } from "./AssetManager";

export interface GameRendererConfig {
  canvas: HTMLCanvasElement;
  themeManager: ThemeManager;
  assetManager: AssetManager;
}

export class GameRenderer {
  private ctx: CanvasRenderingContext2D;
  private canvas: HTMLCanvasElement;
  private sharedState: SharedRendererState;
  private layers: RenderLayer[] = [];
  private lastTime: number = 0;

  constructor(config: GameRendererConfig) {
    this.canvas = config.canvas;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) {
      throw new Error("GameRenderer: Failed to get 2D context from canvas.");
    }
    this.ctx = ctx;
    this.lastTime = performance.now();
    this.sharedState = new SharedRendererState(
      config.themeManager,
      config.assetManager,
    );

    // Default layer stack
    this.layers = [
      new MapLayer(this.sharedState),
      new MapEntityLayer(this.sharedState),
      new EnemyCueLayer(this.sharedState),
      new UnitLayer(this.sharedState),
      new EffectLayer(this.sharedState),
      new OverlayLayer(this.sharedState),
    ];
  }

  public destroy() {
    for (const layer of this.layers) {
      if (layer.destroy) {
        layer.destroy();
      }
    }
    this.layers = [];
    this.sharedState.destroy();
  }

  public get cellSize(): number {
    return this.sharedState.cellSize;
  }

  public setCellSize(size: number) {
    this.sharedState.cellSize = size;
  }

  public setUnitStyle(style: UnitStyle) {
    this.sharedState.unitStyle = style;
  }

  public setOverlay(options: OverlayOption[]) {
    this.sharedState.overlayOptions = options;
  }

  private syncDoorsToGraph(state: GameState) {
    if (!this.sharedState.graph || !state.map.doors) return;

    state.map.doors.forEach((door) => {
      if (door.segment.length === 2) {
        const boundary = this.sharedState.graph?.getBoundary(
          door.segment[0].x,
          door.segment[0].y,
          door.segment[1].x,
          door.segment[1].y,
        );
        if (boundary) {
          const isPassable =
            door.state === "Open" ||
            door.state === "Destroyed" ||
            door.targetState === "Open";
          boundary.type = isPassable ? BoundaryType.Open : BoundaryType.Door;
        }
      }
    });
  }

  public get graph(): Graph | null {
    return this.sharedState.graph;
  }

  public render(state: GameState) {
    const now = performance.now();
    const deltaTime = now - this.lastTime;
    this.lastTime = now;

    // Update Graph if map changed
    const hasMapData = (state.map.cells && state.map.cells.length > 0) || (state.map.walls && state.map.walls.length > 0);
    if (hasMapData) {
      const mapId = `${state.seed}-${state.map.width}x${state.map.height}-${state.map.cells?.length || 0}`;
      if (this.sharedState.currentMapId !== mapId) {
        this.sharedState.graph = new Graph(state.map);
        this.sharedState.currentMapId = mapId;
        this.sharedState.cells = state.map.cells || [];
      }
    }

    this.syncDoorsToGraph(state);

    const width = state.map.width * this.sharedState.cellSize;
    const height = state.map.height * this.sharedState.cellSize;

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    for (const layer of this.layers) {
      layer.draw(this.ctx, state, deltaTime);
    }
  }

  public getCellCoordinates(pixelX: number, pixelY: number): Vector2 {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;

    const x = Math.floor(
      ((pixelX - rect.left) * scaleX) / this.sharedState.cellSize,
    );
    const y = Math.floor(
      ((pixelY - rect.top) * scaleY) / this.sharedState.cellSize,
    );
    return { x, y };
  }

  public getWorldCoordinates(pixelX: number, pixelY: number): WorldPos {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;

    const x = ((pixelX - rect.left) * scaleX) / this.sharedState.cellSize;
    const y = ((pixelY - rect.top) * scaleY) / this.sharedState.cellSize;
    return asWorldPos({ x, y });
  }

  public getPixelCoordinates(x: number, y: number): ScreenPos {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = rect.width / this.canvas.width;
    const scaleY = rect.height / this.canvas.height;

    const pixelX = (x * this.sharedState.cellSize) * scaleX + rect.left;
    const pixelY = (y * this.sharedState.cellSize) * scaleY + rect.top;

    return asScreenPos({ x: pixelX, y: pixelY });
  }
}
