import type { GameState } from "@src/shared/types";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { MapUtils } from "@src/shared/utils/MapUtils";
import type { InputManagerConfig } from "@src/renderer/InputManager";

/** How long a finger rests on a roster card before the card comes away with it. */
const HOLD_MS = 250;
/** A finger that travels further than this first is scrolling the list. */
const HOLD_SLOP = 8;
const ROSTER_CARD = ".deployment-unit-item[data-unit-id]";

export class DeploymentDragController {
  private draggingUnitId: string | null = null;
  private isDragging = false;
  private dragGhost: HTMLElement | null = null;

  private boundDragOver: (e: DragEvent) => void;
  private boundDrop: (e: DragEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;
  private boundCardTouch: (e: TouchEvent) => void;
  private boundCardMenu: (e: Event) => void;

  constructor(private config: InputManagerConfig) {
    this.boundDragOver = this.handleDragOver.bind(this);
    this.boundDrop = this.handleDrop.bind(this);
    this.boundContextMenu = (e: MouseEvent) => e.preventDefault();
    this.boundCardTouch = this.handleCardTouch.bind(this);
    // A long press is the drag, not the browser's menu.
    this.boundCardMenu = (e: Event) => {
      if ((e.target as Element | null)?.closest?.(ROSTER_CARD)) e.preventDefault();
    };
  }

  public get draggingId(): string | null {
    return this.draggingUnitId;
  }

  public get draggingActive(): boolean {
    return this.isDragging;
  }

  public setDraggingActive(val: boolean) {
    this.isDragging = val;
  }

  public init() {
    document.addEventListener("touchstart", this.boundCardTouch, { passive: true });
    document.addEventListener("contextmenu", this.boundCardMenu);
    const canvas = document.getElementById("game-canvas");
    if (canvas) {
      canvas.addEventListener("dragover", this.boundDragOver);
      canvas.addEventListener("drop", this.boundDrop);
      canvas.addEventListener("contextmenu", this.boundContextMenu);
    }
  }

  public destroy() {
    document.removeEventListener("touchstart", this.boundCardTouch);
    document.removeEventListener("contextmenu", this.boundCardMenu);
    const canvas = document.getElementById("game-canvas");
    if (canvas) {
      canvas.removeEventListener("dragover", this.boundDragOver);
      canvas.removeEventListener("drop", this.boundDrop);
      canvas.removeEventListener("contextmenu", this.boundContextMenu);
    }
    this.removeDragGhost();
  }

  public findDragTarget(
    state: GameState,
    cell: { x: number; y: number },
    worldPos: { x: number; y: number }
  ) {
    return state.units.findLast(
      (u) =>
        MathUtils.sameCellPosition(u.pos, cell) &&
        u.isDeployed !== false &&
        u.archetypeId !== "vip" &&
        MathUtils.getDistance(worldPos, u.pos) <= 0.5,
    );
  }

  public startDrag(unitId: string, clientX: number, clientY: number) {
    this.draggingUnitId = unitId;
    this.isDragging = false;
    this.createDragGhost(unitId);
    this.updateDragGhost(clientX, clientY);
    const canvas = document.getElementById("game-canvas");
    if (canvas) canvas.style.cursor = "grabbing";
  }

  public updateDrag(clientX: number, clientY: number) {
    this.isDragging = true;
    this.updateDragGhost(clientX, clientY);
  }

  public endDrag(clientX: number, clientY: number) {
    if (!this.draggingUnitId) return;
    this.removeDragGhost();
    const cell = this.config.getCellCoordinates(clientX, clientY);
    const state = this.config.currentGameState();

    if (state?.status === "Deployment") {
      const isValidSpawn = MapUtils.isValidSpawnPoint(state.map, cell);

      if (isValidSpawn) {
        this.config.onDeployUnit(this.draggingUnitId, cell.x + 0.5, cell.y + 0.5);
      } else {
        this.config.onUndeployUnit(this.draggingUnitId);
      }
    }

    this.draggingUnitId = null;
    const canvas = document.getElementById("game-canvas");
    if (canvas) canvas.style.cursor = "default";
    setTimeout(() => {
      this.isDragging = false;
    }, 0);
  }

  private cancelDrag() {
    this.removeDragGhost();
    this.draggingUnitId = null;
    this.isDragging = false;
    const canvas = document.getElementById("game-canvas");
    if (canvas) canvas.style.cursor = "default";
  }

  /**
   * HTML5 drag does not work by touch: a roster card held for a moment comes
   * away under the finger and is placed where it is let go (voidlock-qxw74).
   */
  private handleCardTouch(e: TouchEvent) {
    if (e.touches.length !== 1) return;
    if (this.config.currentGameState()?.status !== "Deployment") return;
    const card = (e.target as Element | null)?.closest?.<HTMLElement>(ROSTER_CARD);
    const unitId = card?.dataset.unitId;
    if (!card || !unitId) return;

    const { clientX, clientY } = e.touches[0];
    let held = false;
    const timer = window.setTimeout(() => {
      held = true;
      this.startDrag(unitId, clientX, clientY);
    }, HOLD_MS);

    const move = (ev: TouchEvent) => {
      const touch = ev.touches[0];
      if (!held) {
        if (Math.hypot(touch.clientX - clientX, touch.clientY - clientY) > HOLD_SLOP) stop();
        return;
      }
      // Neither the list nor the map scrolls under a card being carried.
      ev.preventDefault();
      ev.stopPropagation();
      this.updateDrag(touch.clientX, touch.clientY);
    };
    const end = (ev: TouchEvent) => {
      stop();
      if (!held) return;
      // Nor is it a tap on the card.
      ev.preventDefault();
      ev.stopPropagation();
      const touch = ev.changedTouches[0];
      const over = document.elementFromPoint(touch.clientX, touch.clientY);
      if (ev.type === "touchend" && over?.id === "game-canvas") {
        this.endDrag(touch.clientX, touch.clientY);
      } else {
        this.cancelDrag();
      }
    };
    const stop = () => {
      window.clearTimeout(timer);
      card.removeEventListener("touchmove", move);
      card.removeEventListener("touchend", end);
      card.removeEventListener("touchcancel", end);
    };
    card.addEventListener("touchmove", move, { passive: false });
    card.addEventListener("touchend", end);
    card.addEventListener("touchcancel", end);
  }

  private handleDragOver(e: DragEvent) {
    if (this.config.currentGameState()?.status !== "Deployment") return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  }

  private handleDrop(e: DragEvent) {
    if (this.config.currentGameState()?.status !== "Deployment") return;
    e.preventDefault();
    const data = e.dataTransfer?.getData("application/voidlock-unit");
    if (data) {
      const unit = JSON.parse(data);
      const cell = this.config.getCellCoordinates(e.clientX, e.clientY);
      this.config.onDeployUnit(unit.id, cell.x + 0.5, cell.y + 0.5);
    }
  }

  private createDragGhost(unitId: string) {
    this.removeDragGhost();
    this.dragGhost = document.createElement("div");
    this.dragGhost.className = "deployment-drag-ghost";
    this.dragGhost.style.position = "fixed";
    this.dragGhost.style.pointerEvents = "none";
    this.dragGhost.style.zIndex = "10000";
    this.dragGhost.style.width = "40px";
    this.dragGhost.style.height = "40px";
    this.dragGhost.style.borderRadius = "50%";
    this.dragGhost.style.background = "var(--color-primary, #0f0)";
    this.dragGhost.style.border = "3px solid var(--color-black)";
    this.dragGhost.style.display = "flex";
    this.dragGhost.style.alignItems = "center";
    this.dragGhost.style.justifyContent = "center";
    this.dragGhost.style.color = "var(--color-black)";
    this.dragGhost.style.fontWeight = "bold";
    // The number the map and the roster card show for this soldier.
    const unit = this.config.currentGameState()?.units.find((u) => u.id === unitId);
    this.dragGhost.textContent = String(unit?.tacticalNumber ?? "");
    document.body.appendChild(this.dragGhost);
  }

  private updateDragGhost(clientX: number, clientY: number) {
    if (this.dragGhost) {
      this.dragGhost.style.left = `${clientX - 20}px`;
      this.dragGhost.style.top = `${clientY - 20}px`;
    }
  }

  private removeDragGhost() {
    if (this.dragGhost) {
      this.dragGhost.remove();
      this.dragGhost = null;
    }
  }
}
