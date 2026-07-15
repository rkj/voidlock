import type { GameState } from "@src/shared/types";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { MapUtils } from "@src/shared/utils/MapUtils";
import type { InputManagerConfig } from "@src/renderer/InputManager";

export class DeploymentDragController {
  private draggingUnitId: string | null = null;
  private isDragging = false;
  private dragGhost: HTMLElement | null = null;

  private boundDragOver: (e: DragEvent) => void;
  private boundDrop: (e: DragEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;

  constructor(private config: InputManagerConfig) {
    this.boundDragOver = this.handleDragOver.bind(this);
    this.boundDrop = this.handleDrop.bind(this);
    this.boundContextMenu = (e: MouseEvent) => e.preventDefault();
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
    const canvas = document.getElementById("game-canvas");
    if (canvas) {
      canvas.addEventListener("dragover", this.boundDragOver);
      canvas.addEventListener("drop", this.boundDrop);
      canvas.addEventListener("contextmenu", this.boundContextMenu);
    }
  }

  public destroy() {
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
    this.dragGhost.textContent = unitId.split("-").pop() || "U";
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
