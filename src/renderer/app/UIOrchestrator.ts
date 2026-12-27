import type { GameClient } from "@src/client/GameClient";
import type { ModalService } from "@src/renderer/ui/ModalService";
import { Logger } from "@src/shared/Logger";
import type { GameState } from "@src/shared/types";
import type { MissionReport } from "@src/shared/campaign_types";
import { TimeUtility } from "@src/renderer/TimeUtility";
import { DebugUtility } from "@src/renderer/DebugUtility";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import { t } from "@src/renderer/i18n";
import type { InputDispatcher } from "@src/renderer/InputDispatcher";
import { InputPriority } from "@src/renderer/types/input";
import { I18nKeys } from "@src/renderer/i18n/keys";

export interface UIOrchestratorDependencies {
  gameClient: GameClient;
  modalService: ModalService;
  getCurrentGameState: () => GameState | null;
  inputDispatcher?: InputDispatcher;
}

export class UIOrchestrator {
  constructor(private deps: UIOrchestratorDependencies) {}

  private closeDrawers(): boolean {
    let closed = false;
    document
      .querySelectorAll("#soldier-panel.active, #right-panel.active")
      .forEach((panel) => {
        panel.classList.remove("active");
        closed = true;
      });
    return closed;
  }

  public setupResponsiveDrawers() {
    // An open drawer is closed by Escape, Q or browser Back before anything else.
    this.deps.inputDispatcher?.pushContext({
      id: "drawers",
      priority: InputPriority.Game + 1,
      trapsFocus: false,
      handleKeyDown: (e) =>
        (e.key === "Escape" || e.key.toLowerCase() === "q") &&
        this.closeDrawers(),
      dismiss: () => this.closeDrawers(),
      getShortcuts: () => [],
    });

    // Use delegated event listeners at the body level because these toggles
    // are injected/replaced dynamically by HUDManager (ADR 0052).
    document.body.addEventListener("click", (e) => {
      const target = e.target as HTMLElement;
      const toggleSquad = target.closest("#btn-toggle-squad");
      const toggleRight = target.closest("#btn-toggle-right");
      
      const soldierPanel = document.getElementById("soldier-panel");
      const rightPanel = document.getElementById("right-panel");

      if (toggleSquad && soldierPanel) {
        e.stopPropagation();
        soldierPanel.classList.toggle("active");
        if (rightPanel) rightPanel.classList.remove("active");
      }

      if (toggleRight && rightPanel) {
        e.stopPropagation();
        rightPanel.classList.toggle("active");
        if (soldierPanel) soldierPanel.classList.remove("active");
      }
    });

    const gameContainer = document.getElementById("game-container");
    if (gameContainer) {
      gameContainer.addEventListener("click", () => {
        if (window.innerWidth < 768) this.closeDrawers();
      });
    }
  }

  public setMissionHUDVisible(visible: boolean) {
    const state = this.deps.getCurrentGameState();
    const isPrologue = state?.missionType === "Prologue";
    
    // In prologue, we never hide the HUD, but we might dim it (via binders)
    if (isPrologue && !visible) {
        return; 
    }

    const topBar = document.getElementById("top-bar");
    const soldierPanel = document.getElementById("soldier-panel");
    const rightPanel = document.getElementById("right-panel");
    const display = visible ? "flex" : "none";
    if (topBar) topBar.style.display = display;
    if (soldierPanel) soldierPanel.style.display = display;
    if (rightPanel) rightPanel.style.display = display;
  }

  /**
   * Authoritative sync of the speed UI based on the GameClient state.
   * NOTE: Most mission UI labels are handled by HUDManager from the authoritative engine state.
   */
  public syncSpeedUI() {
    // Immediate feedback for local state changes if needed, 
    // but mission labels are now authoritative from HUDManager (ADR 0048).
    const speedSlider = document.getElementById("game-speed") as HTMLInputElement;
    if (speedSlider) {
      const targetScale = this.deps.gameClient.getTargetScale();
      const sliderVal = TimeUtility.scaleToSlider(targetScale);
      
      // Only update if not focused to avoid fighting the user
      if (document.activeElement !== speedSlider) {
        speedSlider.value = sliderVal.toString();
      }
    }
  }

  public async copyWorldState() {
    const state = this.deps.getCurrentGameState();
    if (!state) return;

    // DebugUtility includes replay data and falls back to logging the JSON
    // when the Clipboard API is unavailable.
    await DebugUtility.copyWorldState(
      state,
      this.deps.gameClient.getReplayData(),
      CAMPAIGN_DEFAULTS.VERSION,
      this.deps.modalService,
    );
  }

  public togglePause() {
    Logger.debug("[UIOrch] togglePause");
    this.deps.gameClient.togglePause();
  }

  /** `report` is the outcome of the replayed mission, when it has one. */
  public exportReplay(report?: MissionReport) {
    const replay = this.deps.gameClient.getReplayData();
    if (!replay) {
      void this.deps.modalService.alert(t(I18nKeys.error.replay_no_data));
      return;
    }

    const blob = new Blob([JSON.stringify({ ...replay, report })], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `voidlock_replay_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  public setupAdditionalUIBindings(callbacks: {
    onTimeScaleChange?: (scale: number) => void;
  } = {}) {
    // Handle global speed slider input (ADR 0048)
    document.addEventListener("input", (e) => {
      const target = e.target as HTMLInputElement;
      if (target && (target.id === "game-speed" || target.classList.contains("mobile-speed-slider"))) {
        // Skip if this input event was triggered by UIBinder programmatic sync
        if (target.getAttribute("data-is-binding") === "true") return;

        const val = parseFloat(target.value);
        const scale = TimeUtility.sliderToScale(val);
        
        if (callbacks.onTimeScaleChange) {
          callbacks.onTimeScaleChange(scale);
        } else {
          // Fallback if callback not provided
          if (this.deps.gameClient.getIsPaused() && scale > 0) {
            this.deps.gameClient.resume();
          }
          this.deps.gameClient.setTimeScale(scale);
          this.syncSpeedUI();
        }
      }
    });
  }
}
