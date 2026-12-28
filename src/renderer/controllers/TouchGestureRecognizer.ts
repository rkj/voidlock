import type { InputManagerConfig } from "@src/renderer/InputManager";
import type { DeploymentDragController } from "./DeploymentDragController";

export class TouchGestureRecognizer {
  private lastTouchPos: { x: number; y: number } | null = null;
  private lastTouchDistance: number | null = null;
  private lastTouchCenter: { x: number; y: number } | null = null;
  private touchStartTime: number | null = null;
  private hasMovedSignificantly = false;

  constructor(
    private config: InputManagerConfig,
    private dragController: DeploymentDragController,
  ) {}

  public handleTouchStart(e: TouchEvent): boolean {
    if (this.config.isDebriefing()) return false;
    const target = e.target as HTMLElement;
    if (target.id !== "game-canvas" && !target.closest("#game-container")) {
      // A swipe on a panel is not a continuation of the last touch on the map.
      this.forget();
      return false;
    }

    if (e.touches.length === 1) {
      const touch = e.touches[0];
      this.lastTouchPos = { x: touch.clientX, y: touch.clientY };
      this.touchStartTime = Date.now();
      this.hasMovedSignificantly = false;

      const state = this.config.currentGameState();
      if (state?.status === "Deployment") {
        const cell = this.config.getCellCoordinates(touch.clientX, touch.clientY);
        const worldPos = this.config.getWorldCoordinates(touch.clientX, touch.clientY);

        const bestUnit = this.dragController.findDragTarget(state, cell, worldPos);

        if (bestUnit) {
          this.dragController.startDrag(bestUnit.id, touch.clientX, touch.clientY);
          return true;
        }
      }
    } else if (e.touches.length === 2) {
      this.lastTouchDistance = this.getTouchDistance(e.touches);
      this.lastTouchCenter = this.getTouchCenter(e.touches);
      this.dragController.endDrag(e.touches[0].clientX, e.touches[0].clientY);
    }
    return false;
  }

  public handleTouchMove(e: TouchEvent): boolean {
    if (this.config.isDebriefing()) return false;

    if (e.touches.length === 1 && this.lastTouchPos) {
      const touch = e.touches[0];
      const dx = touch.clientX - this.lastTouchPos.x;
      const dy = touch.clientY - this.lastTouchPos.y;

      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        this.hasMovedSignificantly = true;
      }

      if (this.dragController.draggingId) {
        this.dragController.updateDrag(touch.clientX, touch.clientY);
      } else {
        this.config.panMapBy(-dx, -dy);
      }

      this.lastTouchPos = { x: touch.clientX, y: touch.clientY };
      return true;
    } if (e.touches.length === 2 && this.lastTouchDistance && this.lastTouchCenter) {
      const distance = this.getTouchDistance(e.touches);
      const center = this.getTouchCenter(e.touches);

      const ratio = distance / this.lastTouchDistance;
      this.config.zoomMap(ratio, center.x, center.y);

      const dx = center.x - this.lastTouchCenter.x;
      const dy = center.y - this.lastTouchCenter.y;
      this.config.panMapBy(dx, dy);

      this.lastTouchDistance = distance;
      this.lastTouchCenter = center;
      return true;
    }
    return false;
  }

  public handleTouchEnd(e: TouchEvent): boolean {
    if (this.config.isDebriefing()) return false;

    if (this.dragController.draggingId) {
      const touch = e.changedTouches[0];
      this.dragController.endDrag(touch.clientX, touch.clientY);
      return true;
    }

    if (e.touches.length === 0 && this.lastTouchPos && !this.hasMovedSignificantly) {
      const duration = Date.now() - (this.touchStartTime || 0);
      if (duration < 300) {
        const mouseEvent = new MouseEvent("mousedown", {
          clientX: this.lastTouchPos.x,
          clientY: this.lastTouchPos.y,
        });
        this.forget();
        this.config.handleCanvasClick(mouseEvent);
        return true;
      }
    }

    this.forget();
    return false;
  }

  private forget() {
    this.lastTouchPos = null;
    this.lastTouchDistance = null;
    this.lastTouchCenter = null;
  }

  private getTouchDistance(touches: TouchList): number {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  private getTouchCenter(touches: TouchList): { x: number; y: number } {
    return {
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2,
    };
  }
}
