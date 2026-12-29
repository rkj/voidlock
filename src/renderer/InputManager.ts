import type { ScreenManager } from "@src/renderer/ScreenManager";
import type { MenuController } from "@src/renderer/MenuController";
import type { GameState } from "@src/shared/types";
import type { InputContext, ShortcutInfo } from "@src/renderer/types/input";
import { InputPriority } from "@src/renderer/types/input";
import type { InputDispatcher } from "./InputDispatcher";
import { DeploymentDragController } from "./controllers/DeploymentDragController";
import { TouchGestureRecognizer } from "./controllers/TouchGestureRecognizer";

export interface InputManagerConfig {
  screenManager: ScreenManager;
  menuController: MenuController;
  inputDispatcher: InputDispatcher;
  togglePause: () => void;
  handleMenuInput: (key: string, shiftHeld?: boolean) => void;
  abortMission: () => void;
  onUnitDeselect: () => void;
  handleCanvasClick: (e: MouseEvent) => void;
  onToggleDebug: (enabled: boolean) => void;
  onToggleLos: (enabled: boolean) => void;
  currentGameState: () => GameState | null;
  isDebriefing: () => boolean;
  getSelectedUnitId: () => string | null;
  onDeployUnit: (unitId: string, targetX: number, targetY: number) => void;
  onUndeployUnit: (unitId: string) => void;
  getCellCoordinates: (pixelX: number, pixelY: number) => { x: number; y: number };
  getWorldCoordinates: (pixelX: number, pixelY: number) => { x: number; y: number };
  cycleUnits: (reverse?: boolean) => void;
  panMap: (direction: string) => void;
  panMapBy: (dx: number, dy: number) => void;
  zoomMap: (ratio: number, cx: number, cy: number) => void;
}

export class InputManager implements InputContext {
  public id = "TacticalInput";
  public priority = InputPriority.Game;

  public get trapsFocus(): boolean {
    return this.config.currentGameState()?.status === "Deployment";
  }

  public get container(): HTMLElement | undefined {
    return document.getElementById("screen-mission") ?? undefined;
  }

  private dragController: DeploymentDragController;
  private touchRecognizer: TouchGestureRecognizer;

  constructor(private config: InputManagerConfig) {
    this.dragController = new DeploymentDragController(config);
    this.touchRecognizer = new TouchGestureRecognizer(config, this.dragController);
  }

  public init() {
    this.config.inputDispatcher.pushContext(this);
    this.dragController.init();
  }

  public destroy() {
    this.config.inputDispatcher.popContext(this.id);
    this.dragController.destroy();
  }

  public getShortcuts(): ShortcutInfo[] {
    const shortcuts: ShortcutInfo[] = [
      {
        key: "Space",
        label: "Space",
        description: "Toggle Pause",
        category: "General",
      },
      {
        key: "~",
        label: "~",
        description: "Toggle Debug Overlay",
        category: "General",
      },
      {
        key: "L",
        label: "L",
        description: "Toggle LOS Overlay",
        category: "General",
      },
      {
        key: "Escape",
        label: "Esc",
        description: "Deselect / Back",
        category: "General",
      },
      {
        key: "Q",
        label: "Q",
        description: "Abort Mission",
        category: "General",
      },
      {
        key: "Tab",
        label: "Tab",
        description: "Next Unit",
        category: "Navigation",
      },
      {
        key: "Shift+Tab",
        label: "S+Tab",
        description: "Prev Unit",
        category: "Navigation",
      },
      {
        key: "W,A,S,D",
        label: "WASD",
        description: "Pan Map",
        category: "Navigation",
      },
    ];

    for (let i = 1; i <= 9; i++) {
      shortcuts.push({
        key: i.toString(),
        label: i.toString(),
        description: `Menu Action ${i}`,
        category: "Tactical",
      });
    }

    return shortcuts;
  }

  public handleKeyDown(e: KeyboardEvent): boolean {
    if (this.config.isDebriefing() || this.config.screenManager.getCurrentScreen() !== "mission") {
      return false;
    }

    return this.handlePanKey(e)
      ?? this.handleToggleKeys(e)
      ?? this.handleEscapeKey(e)
      ?? this.handleQKey(e)
      ?? this.handleTabKey(e)
      ?? this.handleNumberKey(e)
      ?? this.handleTargetLetterKey(e)
      ?? false;
  }

  private handlePanKey(e: KeyboardEvent): boolean | null {
    const panMap: Record<string, string> = {
      arrowup: "up", w: "up", arrowdown: "down", s: "down",
      arrowleft: "left", a: "left", arrowright: "right", d: "right",
    };
    const dir = panMap[e.key.toLowerCase()];
    if (!dir) return null;
    this.config.panMap(dir);
    return true;
  }

  private handleToggleKeys(e: KeyboardEvent): boolean | null {
    if (e.key === " ") {
      this.config.togglePause();
      return true;
    }
    if (e.key === "~" || e.key === "`") {
      if (this.config.currentGameState()) {
        this.config.onToggleDebug(!this.config.screenManager.getScreenElement("mission")?.classList.contains("debug-overlay-enabled"));
      }
      return true;
    }
    if (e.key.toLowerCase() === "l") {
      if (this.config.currentGameState()) {
        this.config.onToggleLos(!this.config.screenManager.getScreenElement("mission")?.classList.contains("los-overlay-enabled"));
      }
      return true;
    }
    return null;
  }

  private handleEscapeKey(e: KeyboardEvent): boolean | null {
    if (e.key !== "Escape") return null;
    if (this.config.menuController.menuState !== "ACTION_SELECT") {
      this.config.handleMenuInput("q", e.shiftKey);
    } else if (this.config.getSelectedUnitId()) {
      this.config.onUnitDeselect();
    } else {
      this.config.abortMission();
    }
    return true;
  }

  private handleQKey(e: KeyboardEvent): boolean | null {
    if (e.key.toLowerCase() !== "q") return null;
    if (this.config.menuController.menuState !== "ACTION_SELECT") {
      this.config.handleMenuInput("q", e.shiftKey);
    } else if (this.config.getSelectedUnitId()) {
      this.config.onUnitDeselect();
    } else {
      // Abort (with confirm) instead of falling through to GlobalShortcuts.goBack,
      // which would leave the mission without confirmation while the engine ticks.
      this.config.abortMission();
    }
    return true;
  }

  private handleTabKey(e: KeyboardEvent): boolean | null {
    if (e.key !== "Tab") return null;
    const active = document.activeElement;
    const isUIElement = active && active !== document.body && active.id !== "game-canvas";
    if (isUIElement) return false;
    this.config.cycleUnits(e.shiftKey);
    return true;
  }

  private handleNumberKey(e: KeyboardEvent): boolean | null {
    // 0 is the menu's Back option.
    if (!/^[0-9]$/.test(e.key)) return null;
    this.config.handleMenuInput(e.key, e.shiftKey);
    return true;
  }

  /** Targets past 9 are named by letters; the letters with a use of their own were taken above. */
  private handleTargetLetterKey(e: KeyboardEvent): boolean | null {
    const menu = this.config.menuController.menuState;
    if (menu !== "TARGET_SELECT" && !(menu === "UNIT_SELECT" && e.key.toUpperCase() === "V")) {
      return null;
    }
    if (!/^[a-z]$/i.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return null;
    this.config.handleMenuInput(e.key.toUpperCase(), e.shiftKey);
    return true;
  }

  public handleMouseDown(e: MouseEvent): boolean {
    if (this.config.isDebriefing()) return false;
    this.config.menuController.selection.isShiftHeld = e.shiftKey;

    const target = e.target as HTMLElement;
    if (target.id !== "game-canvas") return false;

    const state = this.config.currentGameState();
    if (state?.status !== "Deployment") return false;

    const cell = this.config.getCellCoordinates(e.clientX, e.clientY);
    const worldPos = this.config.getWorldCoordinates(e.clientX, e.clientY);

    const bestUnit = this.dragController.findDragTarget(state, cell, worldPos);

    if (bestUnit) {
      this.dragController.startDrag(bestUnit.id, e.clientX, e.clientY);
      return true;
    }
    return false;
  }

  public handleMouseMove(e: MouseEvent): boolean {
    if (this.config.isDebriefing()) return false;

    if (this.dragController.draggingId) {
      this.dragController.updateDrag(e.clientX, e.clientY);
      return true;
    }

    const target = e.target as HTMLElement;
    if (target.id === "game-canvas") {
      const canvas = document.getElementById("game-canvas");
      if (canvas) {
        const state = this.config.currentGameState();
        if (state?.status === "Deployment") {
          const cell = this.config.getCellCoordinates(e.clientX, e.clientY);
          const worldPos = this.config.getWorldCoordinates(e.clientX, e.clientY);
          const bestUnit = this.dragController.findDragTarget(state, cell, worldPos);
          if (bestUnit) {
            canvas.style.cursor = "grab";
          } else {
            canvas.style.cursor = "default";
          }
        }
      }
    }
    return false;
  }

  public handleMouseUp(e: MouseEvent): boolean {
    if (this.config.isDebriefing()) return false;

    if (this.dragController.draggingId) {
      this.dragController.endDrag(e.clientX, e.clientY);
      return true;
    }

    const target = e.target as HTMLElement;
    if (target.id === "game-canvas") {
      if (!this.dragController.draggingActive) {
        this.config.handleCanvasClick(e);
        return true;
      }
    }

    return false;
  }

  public handleWheel(e: WheelEvent): boolean {
    if (this.config.isDebriefing()) return false;
    const target = e.target as HTMLElement;
    if (target.id !== "game-canvas" && !target.closest("#game-container"))
      return false;

    const ratio = e.deltaY > 0 ? 0.9 : 1.1;
    this.config.zoomMap(ratio, e.clientX, e.clientY);
    return true;
  }

  public handleTouchStart(e: TouchEvent): boolean {
    return this.touchRecognizer.handleTouchStart(e);
  }

  public handleTouchMove(e: TouchEvent): boolean {
    return this.touchRecognizer.handleTouchMove(e);
  }

  public handleTouchEnd(e: TouchEvent): boolean {
    return this.touchRecognizer.handleTouchEnd(e);
  }
}
