import type { InputDispatcher } from "@src/renderer/InputDispatcher";
import type { ShortcutInfo } from "@src/renderer/types/input";
import { UIUtils } from "@src/renderer/utils/UIUtils";
import { t, applyLocale } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import type { MissionSetupManager } from "@src/renderer/app/MissionSetupManager";
import { BaseScreen } from "./BaseScreen";

export interface MissionSetupScreenConfig {
  containerId: string;
  inputDispatcher: InputDispatcher;
  missionSetupManager: MissionSetupManager;
  onBack: () => void;
}

export class MissionSetupScreen extends BaseScreen {
  private missionSetupManager: MissionSetupManager;
  private onBack: () => void;

  constructor(config: MissionSetupScreenConfig) {
    super(config.containerId, config.inputDispatcher, "mission-setup");
    this.missionSetupManager = config.missionSetupManager;
    this.onBack = config.onBack;
  }

  public override show() {
    super.show();
    this.missionSetupManager.attachEventListeners();
    this.localize();
  }

  private localize() {
    applyLocale();
    this.missionSetupManager.updateDepthInput?.();

    // Start Button (some special handling might be needed if it was btn-start-mission)
    const startBtn = this.container.querySelector("#btn-launch-mission");
    if (startBtn) startBtn.textContent = t(I18nKeys.hud.start_mission);
    
    // Back Button
    const backBtn = this.container.querySelector("#btn-setup-back");
    if (backBtn) backBtn.textContent = t(I18nKeys.common.back);
  }

  protected override getShortcuts(): ShortcutInfo[] {
    return [
      ...super.getShortcuts(),
      {
        key: "ESC",
        label: t(I18nKeys.common.back),
        description: t(I18nKeys.common.shortcuts.save_return),
        category: "Navigation",
      },
    ];
  }

  protected override handleKeyDown(e: KeyboardEvent): boolean {
    if (
      e.key === "ArrowDown" ||
      e.key === "ArrowUp" ||
      e.key === "ArrowLeft" ||
      e.key === "ArrowRight"
    ) {
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === "INPUT" || active.tagName === "SELECT")
      ) {
        if (
          (active as HTMLInputElement).type === "number" ||
          (active as HTMLInputElement).type === "range"
        ) {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") return false;
        }
      }
      return UIUtils.handleArrowNavigation(e, this.container);
    }

    if (e.key === "Escape") {
      this.onBack();
      return true;
    }

    return false;
  }
}
