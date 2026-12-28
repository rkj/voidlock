import type { RenderLayer } from "./RenderLayer";
import type { SharedRendererState } from "./SharedRendererState";
import type { Door, Enemy, GameState, Unit, Vector2 } from "@src/shared/types";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { UnitState } from "@src/shared/types";
import { isCellVisible } from "@src/shared/VisibilityUtils";

/** Game time a Lurker's spring and a landed heal stay marked. */
const CUE_MS = 600;
/** Length of the pieces of a heal link, in cells, each tested for sight. */
const LINK_STEP = 0.1;
/** Half the width of an icon, in cells: a filling link starts past it. */
const ICON_REACH = 0.3;
/** The Leech's link: length of one zig and its reach to the side, in cells. */
const ZIG_STEP = 0.18;
const ZIG_REACH = 0.1;
/** Game time the zigzag takes to travel one full wave towards the Leech. */
const ZIG_WAVE_MS = 600;

type Timed = { startedAt: number; completesAt: number };

/**
 * What the newer enemies are about to do or have just done: the Marksman's aim,
 * the Tender's heal, the Lurker's spring, the Breacher's windup on its door and
 * the Signal Leech's drain on a sentry. Drawn under the units so the icons stay
 * readable.
 */
export class EnemyCueLayer implements RenderLayer {
  private get theme() {
    return this.sharedState.theme;
  }
  /** Heals under way at the last frame, by Tender. */
  private channels = new Map<string, { targetId: string; readyAt: number }>();
  private landed: { targetId: string; at: number }[] = [];

  constructor(private sharedState: SharedRendererState) {}

  public draw(ctx: CanvasRenderingContext2D, state: GameState): void {
    this.trackHeals(state);
    for (const enemy of state.enemies) {
      if (enemy.hp <= 0) continue;
      this.drawAim(ctx, state, enemy);
      this.drawHealLink(ctx, state, enemy);
      this.drawSpring(ctx, state, enemy);
      this.drawDrain(ctx, state, enemy);
    }
    this.drawLandedHeals(ctx, state);
    // From the door itself: the Breacher behind it may be out of sight
    for (const door of state.map.doors ?? []) this.drawBreach(ctx, state, door);
  }

  public destroy(): void {
    this.channels.clear();
    this.landed = [];
  }

  private inSight(state: GameState, pos: Vector2): boolean {
    return (
      state.settings.debugOverlayEnabled ||
      isCellVisible(state, Math.floor(pos.x), Math.floor(pos.y))
    );
  }

  private progress(state: GameState, timed: Timed): number {
    const span = timed.completesAt - timed.startedAt;
    return Math.min(1, Math.max(0, (state.t - timed.startedAt) / Math.max(1, span)));
  }

  private width(divisor: number): number {
    return Math.max(2, this.sharedState.cellSize / divisor);
  }

  private drawAim(ctx: CanvasRenderingContext2D, state: GameState, enemy: Enemy) {
    const aim = enemy.aim;
    if (!aim || !this.inSight(state, enemy.pos)) return;
    const target = state.units.find((u) => u.id === aim.targetId);
    if (!target || !this.onMap(target)) return;

    const cellSize = this.sharedState.cellSize;
    const done = this.progress(state, aim);
    ctx.strokeStyle = this.theme.getColor("--color-danger");

    // The whole line at once, so there is time to get out of it
    ctx.setLineDash([cellSize / 12, cellSize / 12]);
    ctx.lineWidth = this.width(64);
    ctx.globalAlpha = 0.6;
    this.line(ctx, enemy.pos, target.pos);

    ctx.setLineDash([]);
    ctx.lineWidth = this.width(24);
    ctx.globalAlpha = 0.6 + 0.4 * done;
    this.line(ctx, enemy.pos, this.between(enemy.pos, target.pos, done));
    ctx.globalAlpha = 1;
  }

  private drawHealLink(ctx: CanvasRenderingContext2D, state: GameState, enemy: Enemy) {
    const channel = enemy.healChannel;
    if (!channel) return;
    const patient = state.enemies.find((e) => e.id === channel.targetId);
    if (!patient) return;

    ctx.strokeStyle = this.theme.getColor("--color-success");
    ctx.lineWidth = this.width(32);
    ctx.globalAlpha = 0.7;
    this.visibleLine(ctx, state, { from: enemy.pos, to: patient.pos });

    // The icons hide the ends, so the progress is measured across the gap
    const gap = this.clearOfIcons(enemy.pos, patient.pos);
    ctx.lineWidth = this.width(10);
    ctx.globalAlpha = 1;
    const reached = this.between(gap.from, gap.to, this.progress(state, channel));
    this.visibleLine(ctx, state, { from: gap.from, to: reached });
  }

  /** A line between two enemies less the parts under their icons, if any is left. */
  private clearOfIcons(from: Vector2, to: Vector2): { from: Vector2; to: Vector2 } {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length <= ICON_REACH * 2) return { from, to };
    const share = ICON_REACH / length;
    return { from: this.between(from, to, share), to: this.between(from, to, 1 - share) };
  }

  /** A bar over the door that fills until the door gives way. */
  private drawBreach(ctx: CanvasRenderingContext2D, state: GameState, door: Door) {
    if (!door.breach || door.state === "Destroyed" || door.segment.length !== 2) return;

    const cellSize = this.sharedState.cellSize;
    const [a, b] = door.segment;
    const x = ((a.x + b.x) / 2 + 0.5) * cellSize;
    const y = ((a.y + b.y) / 2 + 0.5) * cellSize;
    const length = cellSize * 0.7;
    const thickness = Math.max(6, cellSize * 0.18);
    const upright = door.orientation === "Vertical";
    const width = upright ? thickness : length;
    const height = upright ? length : thickness;
    const left = x - width / 2;
    const top = y - height / 2;
    const filled = length * this.progress(state, door.breach);

    ctx.fillStyle = this.theme.getColor("--color-black");
    ctx.fillRect(left, top, width, height);
    ctx.fillStyle = this.theme.getColor("--color-warning");
    ctx.fillRect(left, top, upright ? width : filled, upright ? filled : height);
    ctx.strokeStyle = this.theme.getColor("--color-danger");
    ctx.lineWidth = this.width(32);
    ctx.strokeRect(left, top, width, height);
  }

  /** A zigzag from a sentry to the Leech that is draining it. */
  private drawDrain(ctx: CanvasRenderingContext2D, state: GameState, enemy: Enemy) {
    const leech = enemy.leech;
    if (!leech?.firing || !this.inSight(state, enemy.pos)) return;
    const turret = state.turrets?.find((t) => t.id === leech.turretId);
    if (!turret) return;

    const cellSize = this.sharedState.cellSize;
    const gap = this.clearOfIcons(MathUtils.getCellCenter(turret.pos), enemy.pos);
    const dx = gap.to.x - gap.from.x;
    const dy = gap.to.y - gap.from.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) return;
    const side = { x: -dy / length, y: dx / length };
    const phase = (state.t % ZIG_WAVE_MS) / ZIG_WAVE_MS;

    ctx.strokeStyle = this.theme.getColor("--color-warning");
    ctx.lineWidth = this.width(20);
    ctx.beginPath();
    ctx.moveTo(gap.from.x * cellSize, gap.from.y * cellSize);
    const zigs = Math.max(2, Math.round(length / ZIG_STEP));
    for (let i = 1; i < zigs; i++) {
      const at = this.between(gap.from, gap.to, i / zigs);
      const reach = ZIG_REACH * Math.sin((i / 2 - phase) * 2 * Math.PI + Math.PI / 4);
      ctx.lineTo((at.x + side.x * reach) * cellSize, (at.y + side.y * reach) * cellSize);
    }
    ctx.lineTo(gap.to.x * cellSize, gap.to.y * cellSize);
    ctx.stroke();
  }

  private drawSpring(ctx: CanvasRenderingContext2D, state: GameState, enemy: Enemy) {
    const ambush = enemy.ambush;
    if (ambush?.phase !== "Pursuing" || !this.inSight(state, enemy.pos)) return;
    const age = state.t - ambush.since;
    if (age < 0 || age >= CUE_MS) return;

    const cellSize = this.sharedState.cellSize;
    const inner = cellSize * (0.32 + (0.15 * age) / CUE_MS);
    const outer = inner + cellSize * 0.18;
    const x = enemy.pos.x * cellSize;
    const y = enemy.pos.y * cellSize;

    ctx.strokeStyle = this.theme.getColor("--color-warning");
    ctx.lineWidth = this.width(24);
    ctx.globalAlpha = 1 - (0.6 * age) / CUE_MS;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      ctx.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
      ctx.lineTo(x + Math.cos(angle) * outer, y + Math.sin(angle) * outer);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /**
   * A heal landed when a channel seen at the last frame is over and the Tender's
   * cooldown has moved on; an interrupted one leaves the cooldown alone.
   */
  private trackHeals(state: GameState) {
    const underWay = new Map<string, { targetId: string; readyAt: number }>();
    for (const enemy of state.enemies) {
      const readyAt = enemy.healReadyAt ?? 0;
      const before = this.channels.get(enemy.id);
      if (enemy.healChannel) {
        underWay.set(enemy.id, { targetId: enemy.healChannel.targetId, readyAt });
      } else if (before && readyAt > before.readyAt) {
        this.landed.push({ targetId: before.targetId, at: state.t });
      }
    }
    this.channels = underWay;
    this.landed = this.landed.filter((h) => state.t >= h.at && state.t - h.at < CUE_MS);
  }

  private drawLandedHeals(ctx: CanvasRenderingContext2D, state: GameState) {
    const cellSize = this.sharedState.cellSize;
    for (const heal of this.landed) {
      const patient = state.enemies.find((e) => e.id === heal.targetId && e.hp > 0);
      if (!patient || !this.inSight(state, patient.pos)) continue;
      const age = (state.t - heal.at) / CUE_MS;

      ctx.strokeStyle = this.theme.getColor("--color-success");
      ctx.lineWidth = this.width(20);
      ctx.globalAlpha = 1 - 0.7 * age;
      ctx.beginPath();
      ctx.arc(
        patient.pos.x * cellSize,
        patient.pos.y * cellSize,
        cellSize * (0.36 + 0.16 * age),
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  private onMap(unit: Unit): boolean {
    return (
      unit.hp > 0 &&
      unit.isDeployed !== false &&
      unit.state !== UnitState.Dead &&
      unit.state !== UnitState.Extracted
    );
  }

  private between(from: Vector2, to: Vector2, share: number): Vector2 {
    return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
  }

  private line(ctx: CanvasRenderingContext2D, from: Vector2, to: Vector2) {
    const cellSize = this.sharedState.cellSize;
    ctx.beginPath();
    ctx.moveTo(from.x * cellSize, from.y * cellSize);
    ctx.lineTo(to.x * cellSize, to.y * cellSize);
    ctx.stroke();
  }

  /** The stretches of a line that run through cells in sight. */
  private visibleLine(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    { from, to }: { from: Vector2; to: Vector2 },
  ) {
    const pieces = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / LINK_STEP);
    let start: Vector2 | null = null;
    for (let i = 0; i < pieces; i++) {
      const a = this.between(from, to, i / pieces);
      const seen = this.inSight(state, this.between(from, to, (i + 0.5) / pieces));
      if (seen) start ??= a;
      if (start && (!seen || i === pieces - 1)) {
        this.line(ctx, start, seen ? to : a);
        start = null;
      }
    }
  }
}
