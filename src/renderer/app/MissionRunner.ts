import type { GameState } from "@src/shared/types";
import { MissionType, MapGeneratorType } from "@src/shared/types";
import type { MissionReport } from "@src/shared/campaign_types";
import type { MissionCoordinator } from "./MissionCoordinator";
import type { MissionSetupManager } from "./MissionSetupManager";
import type { NavigationOrchestrator } from "./NavigationOrchestrator";
import type { UIOrchestrator } from "./UIOrchestrator";
import type { GameClient } from "@src/client/GameClient";
import type { CampaignManager } from "@src/renderer/campaign/CampaignManager";
import type { HUDManager } from "@src/renderer/ui/HUDManager";
import type { MenuController } from "@src/renderer/MenuController";
import { Logger } from "@src/shared/Logger";
import type { ModalService } from "@src/renderer/ui/ModalService";
import { MapSchemaValidator } from "@src/shared/validation/MapSchemaValidator";
import prologueMap from "@src/content/maps/prologue.json";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

export interface MissionRunnerDependencies {
  missionCoordinator: MissionCoordinator;
  missionSetupManager: MissionSetupManager;
  navigationOrchestrator?: NavigationOrchestrator;
  uiOrchestrator?: UIOrchestrator;
  gameClient: GameClient;
  campaignManager: CampaignManager;
  hudManager: HUDManager;
  menuController: MenuController;
  modalService: ModalService;
}

export class MissionRunner {
  private currentGameState: GameState | null = null;
  private confirmingAbort = false;
  private selectedUnitId: string | null = null;
  private navigationOrchestrator!: NavigationOrchestrator;
  private uiOrchestrator!: UIOrchestrator;

  constructor(private deps: MissionRunnerDependencies) {
    if (deps.navigationOrchestrator) {
      this.navigationOrchestrator = deps.navigationOrchestrator;
    }
    if (deps.uiOrchestrator) {
      this.uiOrchestrator = deps.uiOrchestrator;
    }
  }

  public setNavigationOrchestrator(nav: NavigationOrchestrator) {
    this.navigationOrchestrator = nav;
  }

  public getSelectedUnitId(): string | null {
    return this.selectedUnitId;
  }

  public setSelectedUnitId(id: string | null) {
    this.selectedUnitId = id;
  }

  public getCurrentGameState(): GameState | null {
    return this.currentGameState;
  }

  public launchMission() {
    // A spent, passed or hidden node takes no mission (voidlock-kar9d).
    const node = this.deps.missionSetupManager.currentCampaignNode;
    if (node && !this.deps.campaignManager.canEnterNode(node.id)) {
      this.deps.missionSetupManager.currentCampaignNode = null;
      this.navigationOrchestrator.handleExternalScreenChange("campaign", true);
      return;
    }

    const config = this.deps.missionSetupManager.saveCurrentConfig();

    const isCampaign = !!this.deps.missionSetupManager.currentCampaignNode;
    if (!this.navigationOrchestrator.switchScreen("mission", isCampaign)) return;
    this.uiOrchestrator.setMissionHUDVisible(true);

    // Handle Prologue Map (ADR 0042)
    let staticMapData = this.deps.missionSetupManager.currentStaticMapData;
    let mapGeneratorType = config.mapGeneratorType;

    if (config.missionType === MissionType.Prologue) {
      const validation = MapSchemaValidator.validate(prologueMap);
      if (!validation.success || !validation.data) {
        throw new Error(`Invalid prologue map: ${validation.error || "No data"}`);
      }
      staticMapData = validation.data;
      mapGeneratorType = MapGeneratorType.Static;
    }

    this.deps.missionCoordinator.launchMission(
      {
        ...config,
        mapGeneratorType,
        seed: config.lastSeed,
        staticMapData,
        campaignNode: this.deps.missionSetupManager.currentCampaignNode ?? undefined,
        skipDeployment: !this.deps.missionSetupManager.manualDeployment || config.missionType === MissionType.Prologue,
        debugSnapshotInterval: config.debugSnapshotInterval || 0,
      },
      (report) => {
        this.onMissionComplete(report);
        return true;
      },
      (state) => this.updateUI(state),
      () => this.syncSpeedUI(),
    );
  }

  /** Returns false, having changed nothing, when there is no saved mission. */
  public resumeMission(): boolean {
    if (!this.deps.gameClient.loadPersistedMissionState()) return false;
    this.navigationOrchestrator.switchScreen("mission");
    this.uiOrchestrator.setMissionHUDVisible(true);

    return this.deps.missionCoordinator.resumeMission(
      (report) => {
        this.onMissionComplete(report);
        return true;
      },
      (state) => this.updateUI(state),
      () => this.syncSpeedUI(),
      (node) => {
        this.deps.missionSetupManager.currentCampaignNode = node;
        if (node) this.navigationOrchestrator.applyCampaignTheme();
      },
    );
  }

  public async abortMission() {
    if (this.confirmingAbort) return;
    this.confirmingAbort = true;
    const confirmed = await this.deps.modalService.confirm(
      t(
        this.abortKeepsSquad()
          ? I18nKeys.hud.abort_confirm
          : I18nKeys.hud.abort_confirm_lost,
      ),
    );
    this.confirmingAbort = false;
    // The mission may have ended while the dialog was open.
    if (!confirmed || this.deps.missionCoordinator.isMissionOver()) return;

    this.deps.missionCoordinator.abortMission({
      currentGameState: this.currentGameState,
      currentCampaignNode: this.deps.missionSetupManager.currentCampaignNode,
      currentSeed: this.deps.missionSetupManager.currentSeed,
      currentSquad: this.deps.missionSetupManager.currentSquad,
      onAbortResolved: (report) => {
        this.onMissionComplete(report);
      },
    });
  }

  /** A Simulation campaign gives back everyone a failed mission lost. */
  private abortKeepsSquad(): boolean {
    if (!this.deps.missionSetupManager.currentCampaignNode) return false;
    const rules = this.deps.campaignManager.getState()?.rules;
    return rules?.deathRule === "Simulation" && rules.difficulty !== "Ironman";
  }

  private onMissionComplete(report: MissionReport) {
    Logger.info("Mission Complete!", report);

    // Clear tactical session state (ADR 0004)
    this.deps.gameClient.clearMissionData();

    // Update campaign state via manager
    if (report.nodeId !== "custom") {
      const outcome = this.deps.campaignManager.processMissionResult(report);

      // Remove dead soldiers from active squad config (voidlock-1c0qz). A
      // retried mission changes nothing, so it loses nobody (voidlock-crz6t).
      const deadIds = new Set(
        report.soldierResults
          .filter((r) => r.status === "Dead")
          .map((r) => r.soldierId),
      );
      if (outcome !== "Retry" && deadIds.size > 0) {
        this.deps.missionSetupManager.currentSquad.soldiers =
          this.deps.missionSetupManager.currentSquad.soldiers.filter(
            (s) => !s?.id || !deadIds.has(s.id),
          );
        this.deps.missionSetupManager.saveCurrentConfig();
      }
    }

    const replayData = this.deps.gameClient.getReplayData();

    // Show debrief screen
    this.navigationOrchestrator.switchScreenWithArgs({
      id: "debrief",
      isCampaign: false,
      updateHash: true,
      force: false,
      showArgs: [report, replayData?.unitStyle || this.deps.missionSetupManager.unitStyle],
    });
  }

  public updateUI(state: GameState) {
    this.currentGameState = state;
    this.deps.hudManager.update(state, this.selectedUnitId);
    this.deps.menuController.update(state);
  }

  public syncSpeedUI() {
    this.uiOrchestrator.syncSpeedUI();
  }

  public setMissionHUDVisible(visible: boolean) {
    this.uiOrchestrator.setMissionHUDVisible(visible);
  }

  public stop() {
    this.deps.gameClient.stop();
  }
}
