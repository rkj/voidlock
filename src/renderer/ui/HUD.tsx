import { createElement } from "@src/renderer/jsx";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

export function HUDTutorialDirective() {
  return (
    <div id="tutorial-directive" class="tutorial-directive-container" data-bind-data-step="|tutorialStepId">
      <span id="tutorial-directive-text"></span>
    </div>
  );
}

export function HUDTopBar() {
  return (
    <div id="top-bar" class="top-bar">
      <button id="btn-toggle-squad" class="drawer-toggle" data-i18n={I18nKeys.hud.roster}>{t(I18nKeys.hud.roster)}</button>
      <div id="game-status">
        <span data-i18n={I18nKeys.hud.time}>{t(I18nKeys.hud.time)}</span>{" "}<span class="time-value" data-bind-text="t" data-bind-transform="toSeconds">0.0</span>s
      </div>
      
      <div
        id="top-threat-container"
        class="threat-container"
        data-bind-display="status"
        data-bind-transform="threatVisibility"
        data-bind-class="missionType|threatDimmed"
      >
        <span class="threat-label" data-i18n={I18nKeys.hud.threat_index}>{t(I18nKeys.hud.threat_index)}</span>
        <div id="top-threat-bar" class="threat-bar">
          {/* Robust Flex-based Dividers every 10% */}
          <div class="threat-dividers">
            <div class="threat-divider"></div>
            <div class="threat-divider"></div>
            <div class="threat-divider"></div>
            <div class="threat-divider"></div>
            <div class="threat-divider"></div>
            <div class="threat-divider"></div>
            <div class="threat-divider"></div>
            <div class="threat-divider"></div>
            <div class="threat-divider"></div>
            <div class="threat-divider"></div>
          </div>
          <div
            id="top-threat-fill"
            class="threat-fill"
            data-bind-style-width="stats.threatLevel"
            data-bind-class="stats.threatLevel|threatFillClass"
          ></div>
        </div>
        <span
          id="top-threat-value"
          class="threat-value"
          data-bind-text="stats.threatLevel|threatPercent"
          data-bind-class="stats.threatLevel|threatValueClass"
        >
          0%
        </span>
      </div>

      <button id="btn-toggle-right" class="drawer-toggle" data-i18n={I18nKeys.hud.targets}>{t(I18nKeys.hud.targets)}</button>

      {/* Speed Control */}
      <div id="speed-control" data-bind-visibility="settings" data-bind-transform="speedVisibility" data-bind-class="missionType|speedDimmed">
        <button id="btn-pause-toggle" data-bind-text="settings" data-bind-transform="pauseText">{t(I18nKeys.hud.pause)}</button>
        <label for="game-speed" data-i18n={I18nKeys.hud.speed}>{t(I18nKeys.hud.speed)}</label>
        <input
          type="range"
          id="game-speed"
          min="0"
          max="100"
          step="1"
          value="50"
          data-bind-value="settings.targetTimeScale"
          data-bind-transform="speedSlider"
          data-bind-min="settings.allowTacticalPause|minSpeedValue"
          title={t(I18nKeys.hud.speed_tooltip, { min: "0.1", max: "10.0" })}
        />
        <span id="speed-value" data-bind-text="settings" data-bind-transform="speedText">1.0x</span>
      </div>

      <button id="btn-give-up" data-i18n={I18nKeys.hud.abort_operation}>
        {t(I18nKeys.hud.abort_operation)}
      </button>
    </div>
  );
}

export function HUDSoldierPanel() {
  return (
    <div id="soldier-panel" class="soldier-panel" data-bind-class="missionType|soldierPanelDimmed">
      <div id="soldier-list">
        {/* Soldier cards injected here */}
      </div>
    </div>
  );
}

export function HUDRightPanel() {
  return (
    <div id="right-panel" class="right-panel" data-bind-class="missionType|rightPanelDimmed">
      {/* Commands and Objectives will be injected here */}
    </div>
  );
}

export function HUDMobileActionPanel() {
  return (
    <div id="mobile-action-panel" class="mobile-only">
      {/* Commands and Deployment will be injected here on mobile */}
    </div>
  );
}
