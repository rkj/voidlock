import type { GameClient } from "@src/client/GameClient";
import type { MenuController } from "@src/renderer/MenuController";
import type { HUDManager } from "@src/renderer/ui/HUDManager";
import type { MissionRunner } from "./MissionRunner";
import type { Renderer } from "@src/renderer/Renderer";
import type { Unit, WorldPos } from "@src/shared/types";
import { UnitState, CommandType, cellCenter } from "@src/shared/types";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { MapUtils } from "@src/shared/utils/MapUtils";

export interface InputOrchestratorConfig {
  gameClient: GameClient;
  menuController: MenuController;
  hudManager: HUDManager;
  missionRunner: MissionRunner;
  getRenderer: () => Renderer | null;
  isTutorialPassive: () => boolean;
}

/**
 * InputOrchestrator consolidates tactical input handling (pan, zoom, cycle units, canvas click).
 * It delegates to specialized managers but owns the high-level orchestration of tactical input.
 */
export class InputOrchestrator {
  private gameClient: GameClient;
  private menuController: MenuController;
  private hudManager: HUDManager;
  private missionRunner: MissionRunner;
  private getRenderer: () => Renderer | null;
  private isTutorialPassive: () => boolean;

  constructor(config: InputOrchestratorConfig) {
    this.gameClient = config.gameClient;
    this.menuController = config.menuController;
    this.hudManager = config.hudManager;
    this.missionRunner = config.missionRunner;
    this.getRenderer = config.getRenderer;
    this.isTutorialPassive = config.isTutorialPassive;
  }

  public handleMenuInput(key: string, shiftHeld: boolean = false) {
    const state = this.missionRunner.getCurrentGameState();
    if (!state) return;
    this.menuController.handleMenuInput(key, state, shiftHeld);
    this.missionRunner.updateUI(state);
  }

  public cycleUnits(reverse: boolean = false) {
    if (this.isTutorialPassive()) return;
    const state = this.missionRunner.getCurrentGameState();
    if (!state) return;
    const units = state.units.filter(
      (u) =>
        u.state !== UnitState.Dead &&
        u.state !== UnitState.Extracted &&
        u.isDeployed !== false,
    );
    if (units.length === 0) return;

    let index = units.findIndex((u) => u.id === this.missionRunner.getSelectedUnitId());
    if (reverse) {
      index = index <= 0 ? units.length - 1 : index - 1;
    } else {
      index = index === -1 || index >= units.length - 1 ? 0 : index + 1;
    }

    const unitId = units[index].id;
    this.missionRunner.setSelectedUnitId(unitId);
    this.centerOnUnit(unitId);
  }

  public centerOnUnit(unitId: string) {
    const state = this.missionRunner.getCurrentGameState();
    const renderer = this.getRenderer();
    if (!state || !renderer) return;
    const unit = state.units.find((u) => u.id === unitId);
    if (unit) {
      const cellSize = renderer.cellSize;
      const container = document.getElementById("game-container");
      if (container) {
        const margin = this.mapMargin();
        container.scrollTo({
          left: unit.pos.x * cellSize + margin.x - container.clientWidth / 2,
          top: unit.pos.y * cellSize + margin.y - container.clientHeight / 2,
          behavior: "smooth",
        });
      }
    }
  }

  public panMap(direction: string) {
    if (this.isTutorialPassive()) return;
    const container = document.getElementById("game-container");
    if (!container) return;
    const panAmount = 100;
    switch (direction) {
      case "up": container.scrollTop -= panAmount; break;
      case "down": container.scrollTop += panAmount; break;
      case "left": container.scrollLeft -= panAmount; break;
      case "right": container.scrollLeft += panAmount; break;
    }
  }

  public panMapBy(dx: number, dy: number) {
    if (this.isTutorialPassive()) return;
    const container = document.getElementById("game-container");
    if (!container) return;
    container.scrollLeft += dx;
    container.scrollTop += dy;
  }

  public zoomMap(ratio: number, centerX: number, centerY: number) {
    const renderer = this.getRenderer();
    if (!renderer) return;
    const container = document.getElementById("game-container");
    if (!container) return;

    const oldCellSize = renderer.cellSize;
    
    // Calculate dynamic minimum zoom to prevent the map from becoming smaller than the screen
    const state = this.missionRunner.getCurrentGameState();
    let minCellSize = 32;
    if (state?.map) {
      const fitWidth = container.clientWidth / state.map.width;
      const fitHeight = container.clientHeight / state.map.height;
      minCellSize = Math.max(32, Math.min(fitWidth, fitHeight));
    }

    const newCellSize = Math.max(minCellSize, Math.min(512, oldCellSize * ratio));
    if (newCellSize === oldCellSize) return;

    const rect = container.getBoundingClientRect();
    const localCX = centerX - rect.left;
    const localCY = centerY - rect.top;
    const scrollX = container.scrollLeft;
    const scrollY = container.scrollTop;
    const actualRatio = newCellSize / oldCellSize;

    renderer.setCellSize(newCellSize);
    if (state) {
      renderer.render(state);
    }

    // Keep the map point under the cursor where it is.
    const margin = this.mapMargin();
    container.scrollLeft =
      (scrollX + localCX - margin.x) * actualRatio + margin.x - localCX;
    container.scrollTop =
      (scrollY + localCY - margin.y) * actualRatio + margin.y - localCY;
  }

  /** The blank space MapCamera puts around the map. */
  private mapMargin() {
    const style = document.getElementById("game-canvas")?.style;
    return {
      x: parseFloat(style?.marginLeft ?? "") || 0,
      y: parseFloat(style?.marginTop ?? "") || 0,
    };
  }

  public onUnitClick(unit: Unit | null, shiftHeld: boolean = false) {
    if (!unit) {
      this.missionRunner.setSelectedUnitId(null);
      const state = this.missionRunner.getCurrentGameState();
      if (state) this.hudManager.update(state, null);
      return;
    }

    if (!this.menuController.isActionAllowed("SELECT_UNIT")) {
      return;
    }

    if (this.menuController.menuState === "UNIT_SELECT") {
      const state = this.missionRunner.getCurrentGameState();
      if (!state) return;
      this.menuController.selectListedUnit(unit.id, state, shiftHeld);
      this.missionRunner.updateUI(state);
      return;
    }

    if (this.missionRunner.getSelectedUnitId() !== unit.id) {
      this.menuController.reset();
    }

    this.missionRunner.setSelectedUnitId(unit.id);
    if (!shiftHeld) {
      this.centerOnUnit(unit.id);
    }
  }

  // WorldPos (not bare Vector2) so a MouseEvent can never sneak through the
  // position branch again (voidlock-0jcjp / regression of voidlock-yo70s).
  public handleCanvasClick(eventOrPos: MouseEvent | WorldPos) {
    const renderer = this.getRenderer();
    if (!renderer) return;
    const state = this.missionRunner.getCurrentGameState();
    if (!state) return;

    let worldPos: WorldPos;
    if ("clientX" in eventOrPos) {
      worldPos = renderer.getWorldCoordinates(eventOrPos.clientX, eventOrPos.clientY);
    } else {
      worldPos = eventOrPos;
    }

    const clickedCell = { x: Math.floor(worldPos.x), y: Math.floor(worldPos.y) };

    if (state.status === "Deployment") {
      if (this.missionRunner.getSelectedUnitId()) {
        const unit = state.units.find((u) => u.id === this.missionRunner.getSelectedUnitId());
        if (unit && unit.archetypeId !== "vip") {
          const isValidSpawn = MapUtils.isValidSpawnPoint(state.map, clickedCell);

          if (isValidSpawn) {
            this.gameClient.applyCommand({
              type: CommandType.DEPLOY_UNIT,
              unitId: unit.id,
              target: cellCenter(clickedCell),
            });
            return;
          }
        }
      }
    }

    const prevState = this.menuController.menuState;
    this.menuController.handleCanvasClick(clickedCell, state);

    if (prevState === "TARGET_SELECT" || this.menuController.menuState !== prevState) {
      this.missionRunner.updateUI(state);
      return;
    }

    const unitAtClick = state.units.find((u) => 
      MathUtils.sameCellPosition(u.pos, clickedCell) && 
      u.state !== UnitState.Dead && 
      u.state !== UnitState.Extracted && 
      u.isDeployed !== false
    );
    if (unitAtClick) this.onUnitClick(unitAtClick);
  }
}
