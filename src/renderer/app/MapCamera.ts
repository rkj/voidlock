import type { GameState } from "@src/shared/types";
import { UnitState } from "@src/shared/types";
import { isCellDiscovered } from "@src/shared/VisibilityUtils";

const MIN_CELL = 32;
const MAX_CELL = 128;
/** A scroll further than this from where the camera left it is the player's. */
const PLAYER_PAN = 12;

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface MapRenderer {
  cellSize: number;
  setCellSize(size: number): void;
  render(state: GameState): void;
}

/** The known cells and the squad, in map cells. */
function knownBounds(state: GameState): Bounds {
  const bounds = {
    left: Infinity,
    top: Infinity,
    right: -Infinity,
    bottom: -Infinity,
  };
  const include = (x: number, y: number) => {
    bounds.left = Math.min(bounds.left, x);
    bounds.top = Math.min(bounds.top, y);
    bounds.right = Math.max(bounds.right, x + 1);
    bounds.bottom = Math.max(bounds.bottom, y + 1);
  };
  for (let y = 0; y < state.map.height; y++) {
    for (let x = 0; x < state.map.width; x++) {
      if (isCellDiscovered(state, x, y)) include(x, y);
    }
  }
  if (bounds.left === Infinity) {
    return {
      left: 0,
      top: 0,
      right: state.map.width,
      bottom: state.map.height,
    };
  }
  return bounds;
}

/** Where the squad is, in map cells. */
function squadCentre(state: GameState): { x: number; y: number } | null {
  const squad = state.units.filter(
    (u) =>
      u.state !== UnitState.Dead &&
      u.state !== UnitState.Extracted &&
      u.isDeployed !== false,
  );
  if (squad.length === 0) return null;
  return {
    x: squad.reduce((sum, u) => sum + u.pos.x, 0) / squad.length,
    y: squad.reduce((sum, u) => sum + u.pos.y, 0) / squad.length,
  };
}

/** The middle of the known span, or the squad when the span does not fit. */
function focusAlong(
  low: number,
  high: number,
  squad: number | undefined,
  viewCells: number,
): number {
  if (high - low <= viewCells || squad === undefined) return (low + high) / 2;
  return Math.min(
    high - viewCells / 2,
    Math.max(low + viewCells / 2, squad),
  );
}

/**
 * Frames the mission map in its container.
 *
 * The canvas gets half a view of blank space on every side, so that any point
 * of the map can sit in the middle: the point there is `scroll / cellSize`,
 * which stays true when the container is resized.
 *
 * Until the player pans or zooms, the camera fits the map to the container and
 * keeps the known rooms and the squad centred, following the squad when the
 * known rooms do not fit.
 */
export class MapCamera {
  private followsMission = true;
  private status: GameState["status"] | null = null;
  private view = "";
  private framed = "";
  private left = 0;
  private top = 0;
  private cell = 0;
  private state: GameState | null = null;
  private observer: ResizeObserver | null = null;

  constructor(
    private container: HTMLElement,
    private canvas: HTMLCanvasElement,
    private renderer: MapRenderer,
  ) {
    canvas.style.flex = "none";
    container.scrollLeft = 0;
    container.scrollTop = 0;
    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => {
        if (this.state) this.frame(this.state);
      });
      this.observer.observe(container);
    }
  }

  public destroy() {
    this.observer?.disconnect();
    this.observer = null;
    this.state = null;
  }

  /** Call after each render of the mission. */
  public frame(state: GameState) {
    this.state = state;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height || !state.map.width || !state.map.height) return;

    this.noticePlayer();
    // Picking a soldier to place moves the view. The mission starts by
    // following the squad again.
    if (this.status === "Deployment" && state.status === "Playing") {
      this.followsMission = true;
      this.framed = "";
    }
    this.status = state.status;

    const view = `${width}x${height}`;
    const resized = view !== this.view;
    const known = knownBounds(state);
    const squad = squadCentre(state);
    // The squad's cell too: a map wider than the view has to follow it.
    const squadCell = squad ? `${Math.floor(squad.x)},${Math.floor(squad.y)}` : "";
    const framed = `${view} ${known.left},${known.top},${known.right},${known.bottom} ${squadCell}`;
    if (framed === this.framed) return;
    this.view = view;
    this.framed = framed;

    if (resized) this.canvas.style.margin = `${height / 2}px ${width / 2}px`;
    // The map point in the middle is unchanged, so the player's view holds.
    if (!this.followsMission) return;

    if (resized) {
      const fit = Math.min(width / state.map.width, height / state.map.height);
      const cellSize = Math.min(MAX_CELL, Math.max(MIN_CELL, fit));
      if (cellSize !== this.renderer.cellSize) {
        this.renderer.setCellSize(cellSize);
        this.renderer.render(state);
      }
    }

    const cell = this.renderer.cellSize;
    this.container.scrollLeft =
      focusAlong(known.left, known.right, squad?.x, width / cell) * cell;
    this.container.scrollTop =
      focusAlong(known.top, known.bottom, squad?.y, height / cell) * cell;
    // Read back: the browser rounds and clamps scroll positions.
    this.left = this.container.scrollLeft;
    this.top = this.container.scrollTop;
    this.cell = cell;
  }

  private noticePlayer() {
    if (!this.followsMission || !this.framed) return;
    if (
      this.renderer.cellSize !== this.cell ||
      Math.abs(this.container.scrollLeft - this.left) > PLAYER_PAN ||
      Math.abs(this.container.scrollTop - this.top) > PLAYER_PAN
    ) {
      this.followsMission = false;
    }
  }
}
