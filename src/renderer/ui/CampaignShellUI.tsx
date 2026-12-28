import { createElement, Fragment } from "@src/renderer/jsx";
import type { CampaignTabId, CampaignShellMode } from "./CampaignShell";
import type { CampaignState, MetaStats } from "@src/shared/campaign_types";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { isReadyRoomTutorial } from "@src/renderer/controllers/tutorialStage";

interface TopBarProps {
  mode: CampaignShellMode;
  activeTabId: CampaignTabId;
  showTabs: boolean;
  state: CampaignState | null;
  activeMissionType: string | null;
  onTabChange: (tabId: CampaignTabId) => void;
  onMenu: () => void;
}

export function CampaignShellTopBar({
  mode,
  activeTabId,
  showTabs,
  state,
  activeMissionType,
  onTabChange,
  onMenu
}: TopBarProps) {
  const scrap = state?.scrap ?? 0;
  const intel = state?.intel ?? 0;
  const currentSector = state?.currentSector ?? 1;

  return (
    <div id="campaign-shell-top-bar" class="campaign-top-bar flex-row justify-between align-center">
      <div class="shell-title flex-col">
        {mode === "campaign" && (
          <Fragment>
            <div class="shell-mode-label">{t(I18nKeys.hud.shell.active_contract)}</div>
            <div class="shell-mode-value">
              {state ? t(I18nKeys.hud.shell.sector, { sector: currentSector }) : t(I18nKeys.hud.shell.new_authorization)}
            </div>
          </Fragment>
        )}
        {mode === "statistics" && (
          <Fragment>
            <div class="shell-mode-label">{t(I18nKeys.hud.shell.operational_logs)}</div>
            <div class="shell-mode-value">{t(I18nKeys.hud.shell.asset_statistics)}</div>
          </Fragment>
        )}
        {mode === "custom" && (
          <Fragment>
            <div class="shell-mode-label">{t(I18nKeys.hud.shell.simulated_operation)}</div>
            <div class="shell-mode-value">{t(I18nKeys.hud.shell.simulation_protocol)}</div>
          </Fragment>
        )}
        {mode === "global" && (
          <Fragment>
            <div class="shell-mode-label">{t(I18nKeys.hud.shell.terminal)}</div>
            <div class="shell-mode-value">{t(I18nKeys.hud.shell.global_configuration)}</div>
          </Fragment>
        )}
      </div>

      <div class="shell-controls-right flex-row align-center gap-20">
        {mode === "campaign" && state && (
          <div class="shell-resources flex-row gap-15">
            <div class="resource-item" title={t(I18nKeys.hud.credits)}>
              <span class="resource-label">{t(I18nKeys.hud.credits)}</span>
              <span class="resource-value">{scrap}</span>
            </div>
            <div class="resource-item" title={t(I18nKeys.hud.intel)}>
              <span class="resource-label">{t(I18nKeys.hud.intel)}</span>
              <span class="resource-value-accent">{intel}</span>
            </div>
          </div>
        )}

        <div class="shell-tabs flex-row gap-5">
          {showTabs && renderTabs({ mode, state, activeTabId, activeMissionType, onTabChange })}
        </div>

        {mode !== "none" && (
          <button class="back-button shell-menu-button" onClick={onMenu}>
            {t(I18nKeys.menu.main)}
          </button>
        )}
      </div>
    </div>
  );
}

interface FooterProps {
  metaStats: MetaStats;
  syncStatus: "synced" | "syncing" | "local-only";
}

export function CampaignShellFooter({ metaStats, syncStatus }: FooterProps) {
  return (
    <div id="campaign-shell-footer" class="campaign-footer flex-row align-center gap-20">
      <div class="footer-stat flex-row gap-5">
        <span class="footer-stat-label">{t(I18nKeys.hud.kills)}</span>
        <span class="footer-stat-value">{metaStats.totalKills.toLocaleString()}</span>
      </div>
      <div class="footer-stat flex-row gap-5">
        <span class="footer-stat-label">{t(I18nKeys.hud.contracts)}</span>
        <span class="footer-stat-value">{metaStats.totalCampaignsStarted.toLocaleString()}</span>
      </div>
      <div class="footer-stat flex-row gap-5">
        <span class="footer-stat-label">{t(I18nKeys.hud.wins)}</span>
        <span class="footer-stat-value">{metaStats.totalMissionsWon.toLocaleString()}</span>
      </div>

      <div class="flex-grow"></div>

      <SyncStatusUI syncStatus={syncStatus} />
    </div>
  );
}

interface RenderTabsParams {
  mode: CampaignShellMode;
  state: CampaignState | null;
  activeTabId: CampaignTabId;
  activeMissionType: string | null;
  onTabChange: (tabId: CampaignTabId) => void;
}

function buildTabList(
  mode: CampaignShellMode,
  state: CampaignState | null,
  activeMissionType: string | null,
): { id: CampaignTabId; label: string }[] {
  if (mode === "campaign" && state) {
    return buildCampaignTabs(state, activeMissionType);
  }
  if (mode === "statistics") {
    return [
      { id: "stats", label: t(I18nKeys.hud.shell.asset_logs) },
      { id: "engineering", label: t(I18nKeys.hud.shell.system_engineering) },
    ];
  }
  if (mode === "custom") {
    return [
      { id: "setup", label: t(I18nKeys.hud.shell.protocol) },
      { id: "stats", label: t(I18nKeys.hud.shell.asset_logs) },
      { id: "settings", label: t(I18nKeys.hud.shell.terminal) },
    ];
  }
  return [];
}

function buildCampaignTabs(
  state: CampaignState,
  activeMissionType: string | null,
): { id: CampaignTabId; label: string }[] {
  const currentNode = state.currentNodeId
    ? state.nodes.find((n) => n.id === state.currentNodeId)
    : null;
  const isShop = currentNode?.type === "Shop";
  // Once the prologue is recorded, neither a saved setup nor the node it was
  // played on holds the player in it.
  const isPrologue =
    !state.history?.length &&
    (activeMissionType === "Prologue" ||
      currentNode?.missionType === "Prologue");
  const isMission2 = isReadyRoomTutorial(state);

  if (isPrologue || isMission2) {
    return [
      { id: "ready-room", label: t(I18nKeys.hud.shell.asset_management_hub) }
    ];
  }
  return [
    { id: "sector-map", label: t(I18nKeys.hud.shell.operational_map) },
    { id: "ready-room", label: isShop ? t(I18nKeys.hud.shell.procurement_hub) : t(I18nKeys.hud.shell.asset_management_hub) },
    { id: "engineering", label: t(I18nKeys.hud.shell.system_engineering) },
    { id: "stats", label: t(I18nKeys.hud.shell.asset_logs) },
    { id: "settings", label: t(I18nKeys.hud.shell.terminal) },
  ];
}

function renderTabs({
  mode,
  state,
  activeTabId,
  activeMissionType,
  onTabChange,
}: RenderTabsParams) {
  const tabs = buildTabList(mode, state, activeMissionType);

  return tabs.map(tab => (
    <button
      class={`tab-button shell-tab ${activeTabId === tab.id ? "active" : ""}`}
      data-id={tab.id}
      onClick={() => onTabChange(tab.id)}
    >
      {tab.label}
    </button>
  ));
}

function SyncStatusUI({ syncStatus }: { syncStatus: "synced" | "syncing" | "local-only" }) {
  let icon = "💾";
  let text = t(I18nKeys.hud.shell.sync.local_only);
  let className = "local";

  if (syncStatus === "synced") {
    icon = "☁️";
    text = t(I18nKeys.hud.shell.sync.cloud_synced);
    className = "synced";
  } else if (syncStatus === "syncing") {
    icon = "🔄";
    text = t(I18nKeys.hud.shell.sync.syncing);
    className = "syncing";
  }

  return (
    <div id="sync-status-indicator" class={`sync-status ${className}`} title={t(I18nKeys.hud.shell.sync.status_title, { status: text })}>
      <span class="sync-icon">{icon}</span>
      <span>{text}</span>
    </div>
  );
}
