import type { RenderLayer } from "./RenderLayer";
import type { SharedRendererState } from "./SharedRendererState";
import type { GameState } from "@src/shared/types";
import { UnitState } from "@src/shared/types";
import { VisibilityPolygon } from "@src/renderer/VisibilityPolygon";
import { isCellVisible } from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { markerRadius, placeDiscs, placeLabels } from "./labelLayout";

export class OverlayLayer implements RenderLayer {
  private get theme() {
    return this.sharedState.theme;
  }

  constructor(private sharedState: SharedRendererState) {}

  public draw(ctx: CanvasRenderingContext2D, state: GameState): void {
    if (state.settings.debugOverlayEnabled) {
      this.renderDebugOverlay(ctx, state);
    }
    if (state.settings.losOverlayEnabled) {
      this.renderLOSOverlay(ctx, state);
    }
    this.renderDeploymentPhase(ctx, state);
    this.renderOverlay(ctx, state);
  }

  public destroy(): void {
    // Basic cleanup
  }

  private renderDeploymentPhase(
    ctx: CanvasRenderingContext2D,
    state: GameState,
  ) {
    if (state.status !== "Deployment") return;
    const cellSize = this.sharedState.cellSize;
    const map = state.map;

    const spawns = map.squadSpawns ?? (map.squadSpawn ? [map.squadSpawn] : []);

    ctx.fillStyle = this.theme.getColorWithAlpha("--color-success", 0.27);
    spawns.forEach((s) => {
      ctx.fillRect(s.x * cellSize, s.y * cellSize, cellSize, cellSize);
      ctx.strokeStyle = this.theme.getColor("--color-success");
      ctx.lineWidth = 2;
      ctx.strokeRect(s.x * cellSize, s.y * cellSize, cellSize, cellSize);
    });
  }

  private renderDebugOverlay(ctx: CanvasRenderingContext2D, state: GameState) {
    const map = state.map;
    const cellSize = this.sharedState.cellSize;
    ctx.fillStyle = this.theme.getColor("--color-text-dim");
    ctx.font = "10px Arial";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        ctx.fillText(`${x},${y}`, x * cellSize + 2, y * cellSize + 2);
      }
    }

    map.doors?.forEach((door) => {
      if (door.segment.length !== 2) return;
      const [p1, p2] = door.segment;
      const cx = ((p1.x + p2.x) / 2) * cellSize + cellSize / 2;
      const cy = ((p1.y + p2.y) / 2) * cellSize + cellSize / 2;
      ctx.fillStyle = this.theme.getColor("--color-hive");
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(door.id, cx + 8, cy);
    });
  }

  private renderLOSOverlay(ctx: CanvasRenderingContext2D, state: GameState) {
    if (!this.sharedState.graph) return;
    const cellSize = this.sharedState.cellSize;

    if (state.settings.debugOverlayEnabled) {
      ctx.strokeStyle = this.theme.getColor("--color-los-soldier");
      ctx.lineWidth = 1;
      state.units.forEach((u) => {
        if (
          u.hp > 0 &&
          u.state !== UnitState.Extracted &&
          u.state !== UnitState.Dead
        ) {
          const width = state.map.width;
          for (let i = 0; i < state.gridState.length; i++) {
            if (state.gridState[i] & 1) {
              const cx = i % width;
              const cy = Math.floor(i / width);
              ctx.beginPath();
              ctx.moveTo(u.pos.x * cellSize, u.pos.y * cellSize);
              ctx.lineTo((cx + 0.5) * cellSize, (cy + 0.5) * cellSize);
              ctx.stroke();
            }
          }
        }
      });
    }

    state.units.forEach((u) => {
      if (
        u.hp > 0 &&
        u.state !== UnitState.Extracted &&
        u.state !== UnitState.Dead
      ) {
        if (!this.sharedState.graph) return;
        const polygon = VisibilityPolygon.compute(
          u.pos,
          this.sharedState.graph,
        );
        if (polygon.length > 0) {
          const x = u.pos.x * cellSize;
          const y = u.pos.y * cellSize;
          const radius = (state.map.width + state.map.height) * cellSize;
          const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
          gradient.addColorStop(0, this.theme.getColor("--color-los-soldier"));
          gradient.addColorStop(
            1,
            this.theme.getColor("--color-los-soldier-fade"),
          );

          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.moveTo(polygon[0].x * cellSize, polygon[0].y * cellSize);
          for (let i = 1; i < polygon.length; i++) {
            ctx.lineTo(polygon[i].x * cellSize, polygon[i].y * cellSize);
          }
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = this.theme.getColor("--color-los-soldier");
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    });

    state.enemies.forEach((e) => {
      if (e.hp > 0) {
        const cell = MathUtils.toCellCoord(e.pos);
        if (!isCellVisible(state, cell.x, cell.y)) return;

        const radius = (state.map.width + state.map.height) * cellSize;
        if (!this.sharedState.graph) return;
        const polygon = VisibilityPolygon.compute(
          e.pos,
          this.sharedState.graph,
        );
        if (polygon.length > 0) {
          const x = e.pos.x * cellSize;
          const y = e.pos.y * cellSize;
          const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
          gradient.addColorStop(0, this.theme.getColor("--color-los-enemy"));
          gradient.addColorStop(
            1,
            this.theme.getColor("--color-los-enemy-fade"),
          );

          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.moveTo(polygon[0].x * cellSize, polygon[0].y * cellSize);
          for (let i = 1; i < polygon.length; i++) {
            ctx.lineTo(polygon[i].x * cellSize, polygon[i].y * cellSize);
          }
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = this.theme.getColor("--color-los-enemy");
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    });
  }

  private renderOverlay(ctx: CanvasRenderingContext2D, state: GameState) {
    if (this.sharedState.overlayOptions.length === 0) return;
    const cellSize = this.sharedState.cellSize;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const labelFont = "bold 18px Arial";
    ctx.font = labelFont;
    const shown = this.sharedState.overlayOptions.flatMap((opt) => {
      if (!opt.pos || opt.renderOnBoard === false) return [];
      let drawX = opt.pos.x;
      let drawY = opt.pos.y;
      if (Number.isInteger(drawX)) drawX += 0.5;
      if (Number.isInteger(drawY)) drawY += 0.5;
      return [
        {
          key: opt.key,
          label: opt.label,
          x: drawX * cellSize,
          y: drawY * cellSize,
          labelWidth: opt.label
            ? ctx.measureText(opt.label).width
            : undefined,
          repeatsKey: opt.label?.endsWith(` ${opt.key}`),
        },
      ];
    });
    // Soldiers standing in a target's cell stay visible beside its disc.
    const soldiers = state.units
      .filter(
        (u) =>
          u.state !== UnitState.Dead &&
          u.state !== UnitState.Extracted &&
          u.isDeployed !== false,
      )
      .map((u) => ({
        x: u.pos.x * cellSize,
        y: u.pos.y * cellSize,
        radius: cellSize / 6,
      }));
    const radius = markerRadius(cellSize);
    const discs = placeDiscs(shown, soldiers, cellSize);
    const markers = shown.map((marker, i) => ({ ...marker, ...discs[i] }));
    // The canvas is exactly the size of the map.
    const places = placeLabels(
      markers,
      state.map.width * cellSize,
      state.map.height * cellSize,
      { radius, soldiers },
    );

    markers.forEach((marker) => {
      ctx.fillStyle = this.theme.getColor("--color-warning");
      ctx.beginPath();
      ctx.arc(marker.x, marker.y, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = this.theme.getColor("--color-black");
      // Two characters need a smaller type to stay inside the disc.
      const size = Math.round(radius * (marker.key.length > 1 ? 0.92 : 1.34));
      ctx.font = `bold ${size}px Arial`;
      ctx.fillText(marker.key, marker.x, marker.y);
    });

    // Names go on after every marker, so no marker is drawn over one.
    markers.forEach((marker, i) => {
      const place = places[i];
      if (!place || !marker.label) return;
      ctx.fillStyle = this.theme.getColor("--color-text");
      ctx.font = labelFont;
      ctx.shadowColor = this.theme.getColor("--color-black");
      ctx.shadowBlur = 4;
      ctx.fillText(marker.label, place.x, place.y);
      ctx.shadowBlur = 0;
    });
  }
}
