import type { RenderLayer } from "./RenderLayer";
import type { SharedRendererState } from "./SharedRendererState";
import type {
  GameState,
  Vector2,
  Unit} from "@src/shared/types";
import {
  UnitState,
  UnitStyle
} from "@src/shared/types";
import {
  isCellDiscovered,
  isCellVisible,
} from "@src/shared/VisibilityUtils";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { enemyOutline } from "./enemyIcon";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

export class UnitLayer implements RenderLayer {
  private get theme() {
    return this.sharedState.theme;
  }
  private get assets() {
    return this.sharedState.assets;
  }

  constructor(private sharedState: SharedRendererState) {}

  public draw(ctx: CanvasRenderingContext2D, state: GameState): void {
    this.renderUnits(ctx, state);
    this.renderEnemies(ctx, state);
  }

  public destroy(): void {
    // Basic cleanup
  }

  private renderUnits(ctx: CanvasRenderingContext2D, state: GameState) {
    const cellSize = this.sharedState.cellSize;

    // Paths first, so that no soldier's number is crossed out.
    for (const unit of state.units) {
      if (
        unit.state === UnitState.Moving &&
        unit.targetPos &&
        unit.isDeployed !== false
      ) {
        this.renderMovementPath(ctx, state, unit);
      }
    }

    state.units.forEach((unit, index) => {
      if (
        unit.state === UnitState.Extracted ||
        unit.state === UnitState.Dead ||
        unit.isDeployed === false
      )
        return;

      const x = unit.pos.x * cellSize;
      const y = unit.pos.y * cellSize;
      // The number on the soldier's card. An escorted VIP has none, and would
      // otherwise take the first soldier's (voidlock-sbfi1).
      const label =
        unit.archetypeId === "vip" ? "VIP" : String(unit.tacticalNumber || index + 1);

      const sprite = this.assets.getUnitSprite(unit.archetypeId);

      if (
        this.sharedState.unitStyle === UnitStyle.Sprites &&
        sprite &&
        sprite.complete &&
        sprite.naturalWidth > 0
      ) {
        const spriteSize = cellSize * 0.24;
        ctx.drawImage(
          sprite,
          x - spriteSize / 2,
          y - spriteSize / 2,
          spriteSize,
          spriteSize,
        );

        ctx.font = `bold ${Math.floor(cellSize / 6)}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.strokeStyle = this.theme.getColor("--color-black");
        ctx.lineWidth = 4;
        ctx.strokeText(label, x, y);
        ctx.fillStyle = this.theme.getColor("--color-white");
        ctx.fillText(label, x, y);
      } else {
        this.renderActivityRing(ctx, { x, y, state: unit.state });

        // One fill for every soldier: red belongs to the aliens.
        ctx.beginPath();
        ctx.arc(x, y, cellSize / 6, 0, Math.PI * 2);
        ctx.fillStyle = this.theme.getColor("--color-primary");
        ctx.fill();
        ctx.strokeStyle = this.theme.getColor("--color-black");
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = this.theme.getColor("--color-black");
        ctx.font = `bold ${this.iconFontSize()}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, x, y);
      }

      if (unit.carriedObjectiveId) {
        // Under the soldier: above are the health and progress bars.
        const labelY = y + cellSize / 6 + Math.max(8, cellSize / 12);
        ctx.font = `bold ${Math.max(9, Math.floor(cellSize / 9))}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.strokeStyle = this.theme.getColor("--color-black");
        ctx.lineWidth = 3;
        const burdened = t(I18nKeys.units.burdened);
        ctx.strokeText(burdened, x, labelY);
        ctx.fillStyle = this.theme.getColor("--color-danger");
        ctx.fillText(burdened, x, labelY);
      }

      this.renderHealthBar(ctx, { x, y, hp: unit.hp, maxHp: unit.maxHp });

      if (unit.state === UnitState.Channeling && unit.channeling) {
        this.renderChannelingBar(ctx, {
          x, y,
          remaining: unit.channeling.remaining,
          total: unit.channeling.totalDuration,
        });
      }
    });
  }

  private iconFontSize(): number {
    return Math.max(9, Math.floor(this.sharedState.cellSize / 6));
  }

  /** A ring round a soldier who is firing (white) or working (cyan). */
  private renderActivityRing(
    ctx: CanvasRenderingContext2D,
    params: { x: number; y: number; state: UnitState },
  ) {
    const { x, y, state } = params;
    if (state !== UnitState.Attacking && state !== UnitState.Channeling) return;

    const cellSize = this.sharedState.cellSize;
    ctx.beginPath();
    ctx.arc(x, y, cellSize / 6 + Math.max(3, cellSize / 24), 0, Math.PI * 2);
    ctx.strokeStyle = this.theme.getColor(
      state === UnitState.Attacking ? "--color-white" : "--color-info",
    );
    ctx.lineWidth = Math.max(2, cellSize / 40);
    ctx.stroke();
  }

  private renderEnemies(ctx: CanvasRenderingContext2D, state: GameState) {
    const cellSize = this.sharedState.cellSize;

    state.enemies.forEach((enemy, index) => {
      if (enemy.hp <= 0) return;

      const cell = MathUtils.toCellCoord(enemy.pos);
      if (
        !isCellVisible(state, cell.x, cell.y) &&
        !state.settings.debugOverlayEnabled
      )
        return;

      const x = enemy.pos.x * cellSize;
      const y = enemy.pos.y * cellSize;
      const size = cellSize / 6;

      const sprite = this.assets.getEnemySprite(enemy.type);
      const idMatch = enemy.id.match(/\d+/);
      const idNum = idMatch ? parseInt(idMatch[0]) : index;
      const indicator = String.fromCharCode(65 + (idNum % 26));

      if (
        this.sharedState.unitStyle === UnitStyle.Sprites &&
        sprite &&
        sprite.complete &&
        sprite.naturalWidth > 0
      ) {
        const spriteSize = cellSize * 0.24;
        ctx.drawImage(
          sprite,
          x - spriteSize / 2,
          y - spriteSize / 2,
          spriteSize,
          spriteSize,
        );

        ctx.font = `bold ${this.iconFontSize()}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.strokeStyle = this.theme.getColor("--color-black");
        ctx.lineWidth = 3;
        ctx.strokeText(indicator, x, y);
        ctx.fillStyle = this.theme.getColor("--color-white");
        ctx.fillText(indicator, x, y);
      } else {
        ctx.beginPath();
        if (enemy.type === "hive") {
          const icon = this.assets.iconImages.Hive;
          if (icon && this.sharedState.unitStyle === UnitStyle.Sprites) {
            const hiveSize = cellSize * 0.24;
            ctx.drawImage(
              icon,
              x - hiveSize / 2,
              y - hiveSize / 2,
              hiveSize,
              hiveSize,
            );
          } else {
            ctx.fillStyle = this.theme.getColor("--color-hive");
            const hiveSize = cellSize * 0.6;
            ctx.rect(x - hiveSize / 2, y - hiveSize / 2, hiveSize, hiveSize);
            ctx.fill();
            ctx.strokeStyle = this.theme.getColor("--color-black");
            ctx.lineWidth = 3;
            ctx.stroke();
          }
          // Render indicator for Hive too
          ctx.fillStyle = this.theme.getColor("--color-text");
          ctx.font = `bold ${this.iconFontSize()}px monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(indicator, x, y);
        } else {
          this.drawEnemyShape(ctx, { x, y, size, type: enemy.type });
          ctx.fillStyle = this.theme.getColor("--color-danger");
          ctx.fill();
          ctx.strokeStyle = this.theme.getColor("--color-black");
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.fillStyle = this.theme.getColor("--color-text");
          ctx.font = `bold ${this.iconFontSize()}px monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(indicator, x, y);
        }

        // Target index rendering (ADR 0017)
        if (enemy.isTargeted && enemy.targetIndex !== undefined) {
          const targetSize = cellSize / 8;
          ctx.fillStyle = this.theme.getColor("--color-primary");
          ctx.font = `bold ${targetSize}px monospace`;
          ctx.textAlign = "left";
          ctx.textBaseline = "bottom";
          ctx.fillText(
            enemy.targetIndex.toString(),
            x + size * 1.5,
            y - size * 1.5,
          );
        }
      }

      this.renderHealthBar(ctx, { x, y, hp: enemy.hp, maxHp: enemy.maxHp });
    });
  }

  private drawEnemyShape(
    ctx: CanvasRenderingContext2D,
    params: { x: number; y: number; size: number; type: string },
  ): void {
    const { x, y, size, type } = params;
    const outline = enemyOutline(type);
    if (outline) {
      outline.forEach(([dx, dy], i) => {
        if (i === 0) ctx.moveTo(x + dx * size, y + dy * size);
        else ctx.lineTo(x + dx * size, y + dy * size);
      });
    } else {
      ctx.arc(x, y, size, 0, Math.PI * 2);
    }
    ctx.closePath();
  }

  private renderHealthBar(
    ctx: CanvasRenderingContext2D,
    params: { x: number; y: number; hp: number; maxHp: number },
  ) {
    const { x, y, hp, maxHp } = params;
    const cellSize = this.sharedState.cellSize;
    const barWidth = cellSize * 0.5;
    const barHeight = 6;
    const yOffset = -cellSize / 6 - 12;

    ctx.fillStyle = this.theme.getColor("--color-black");
    ctx.fillRect(x - barWidth / 2, y + yOffset, barWidth, barHeight);

    const pct = Math.max(0, hp / maxHp);
    ctx.fillStyle =
      pct > 0.5
        ? this.theme.getColor("--color-success")
        : pct > 0.25
          ? this.theme.getColor("--color-warning")
          : this.theme.getColor("--color-danger");
    ctx.fillRect(x - barWidth / 2, y + yOffset, barWidth * pct, barHeight);
  }

  private renderChannelingBar(
    ctx: CanvasRenderingContext2D,
    params: { x: number; y: number; remaining: number; total: number },
  ) {
    const { x, y, remaining, total } = params;
    const cellSize = this.sharedState.cellSize;
    // Wider and taller than the health bar under it: an extraction is a long
    // wait and this is all that shows it moving (voidlock-pf1qu).
    const barWidth = cellSize * 0.75;
    const barHeight = Math.max(8, Math.round(cellSize / 12));
    const yOffset = -cellSize / 6 - 16 - barHeight;

    ctx.fillStyle = this.theme.getColor("--color-black");
    ctx.fillRect(x - barWidth / 2, y + yOffset, barWidth, barHeight);

    const pct = Math.max(0, 1 - remaining / total);
    ctx.fillStyle = this.theme.getColor("--color-info");
    ctx.fillRect(x - barWidth / 2, y + yOffset, barWidth * pct, barHeight);

    ctx.strokeStyle = this.theme.getColor("--color-white");
    ctx.lineWidth = 1;
    ctx.strokeRect(x - barWidth / 2, y + yOffset, barWidth, barHeight);
  }

  private renderMovementPath(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    unit: Unit,
  ) {
    if (!unit.targetPos) return;
    const cellSize = this.sharedState.cellSize;
    const jitter = unit.visualJitter ?? { x: 0, y: 0 };
    const pathPoints: Vector2[] = [unit.targetPos];

    if (unit.path && unit.path.length > 1) {
      for (let i = 1; i < unit.path.length; i++) {
        pathPoints.push({
          x: unit.path[i].x + 0.5 + jitter.x,
          y: unit.path[i].y + 0.5 + jitter.y,
        });
      }
    }

    ctx.strokeStyle = this.theme.getColor("--color-hive");
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 10]);

    // A planned route may run through rooms not yet found; drawing it there
    // would give their layout away.
    const known = (p: Vector2) => {
      const cell = MathUtils.toCellCoord(p);
      return isCellDiscovered(state, cell.x, cell.y);
    };
    let previous: Vector2 = unit.pos;

    pathPoints.forEach((p, idx) => {
      const from = previous;
      previous = p;
      if (!known(from) || !known(p)) return;
      const alpha = Math.max(0.1, 1.0 - idx / Math.max(pathPoints.length, 5));
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(from.x * cellSize, from.y * cellSize);
      ctx.lineTo(p.x * cellSize, p.y * cellSize);
      ctx.stroke();
    });

    ctx.globalAlpha = 1.0;
    ctx.setLineDash([]);
  }
}
