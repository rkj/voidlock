import type { CampaignLoss } from "@src/renderer/screens/DebriefScreen";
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
import type { TutorialManager } from "@src/renderer/controllers/TutorialManager";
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
  tutorialManager?: TutorialManager;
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
    // A tutorial mission launched again, as after an abort, is taught from the start.
    if (config.missionType === MissionType.Prologue) this.deps.tutorialManager?.reset();
    this.uiOrchestrator.setMissionHUDVisible(true);

    try {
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

      this.currentGameState = null;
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
        (report, state) => {
          this.onMissionComplete(report, state);
          return true;
        },
        (state) => this.updateUI(state),
        () => this.syncSpeedUI(),
        (kind, detail) => this.endWithoutResult(kind, detail),
      );
    } catch (e) {
      Logger.error("Failed to start the mission", e);
      this.endWithoutResult("start", e instanceof Error ? e.message : String(e));
    }
  }

  /**
   * Leaves a mission that produced no result: nothing is recorded, and the
   * player is told why (voidlock-i3vts, voidlock-p9v96).
   */
  private endWithoutResult(kind: "start" | "simulation", detail?: string) {
    this.deps.missionCoordinator.stopMission();
    this.navigationOrchestrator.leaveMission();
    this.tellWhyItEnded(kind, detail);
  }

  private tellWhyItEnded(kind: "start" | "simulation", detail?: string) {
    void this.deps.modalService.alert(
      kind === "start"
        ? t(I18nKeys.error.mission_start_failed, { message: detail ?? "" })
        : t(I18nKeys.error.simulation_failed),
    );
  }

  /** Returns false, having changed nothing, when there is no saved mission. */
  public resumeMission(): boolean {
    if (!this.deps.gameClient.loadPersistedMissionState()) return false;

    this.currentGameState = null;
    let resuming = true;
    const resumed = this.deps.missionCoordinator.resumeMission(
      (report, state) => {
        this.onMissionComplete(report, state);
        return true;
      },
      (state) => this.updateUI(state),
      () => this.syncSpeedUI(),
      (node) => {
        this.deps.missionSetupManager.currentCampaignNode = node;
        if (node) {
          // The squad and its supplies, to be written back when this ends.
          this.deps.missionSetupManager.loadAndApplyConfig(true);
          this.navigationOrchestrator.applyCampaignTheme();
        }
      },
      (kind, detail) => {
        // A resume that fails at once returns false, and the caller leaves.
        if (!resuming) {
          this.endWithoutResult(kind, detail);
          return;
        }
        this.deps.missionCoordinator.stopMission();
        this.tellWhyItEnded(kind, detail);
      },
    );
    resuming = false;
    if (!resumed) return false;

    // Only now is there a mission to show (voidlock-cwtuh).
    this.navigationOrchestrator.switchScreen(
      "mission",
      !!this.deps.missionSetupManager.currentCampaignNode,
    );
    this.uiOrchestrator.setMissionHUDVisible(true);
    return true;
  }

  public async abortMission() {
    if (this.confirmingAbort) return;
    this.confirmingAbort = true;
    const release = this.deps.gameClient.holdForDialog();
    const confirmed = await this.deps.modalService.confirm(
      t(
        this.abortKeepsSquad()
          ? I18nKeys.hud.abort_confirm
          : I18nKeys.hud.abort_confirm_lost,
      ),
    );
    this.confirmingAbort = false;
    release();
    // The mission may have ended while the dialog was open.
    if (!confirmed || this.deps.missionCoordinator.isMissionOver()) return;

    this.deps.missionCoordinator.abortMission({
      currentGameState: this.currentGameState,
      currentCampaignNode: this.deps.missionSetupManager.currentCampaignNode,
      currentSeed: this.deps.missionSetupManager.currentSeed,
      currentSquad: this.deps.missionSetupManager.currentSquad,
      onAbortResolved: (report) => {
        this.onMissionComplete(report, this.currentGameState ?? undefined);
      },
    });
  }

  /**
   * A Simulation campaign gives back everyone a failed mission lost, and a
   * failed prologue never counts.
   */
  private abortKeepsSquad(): boolean {
    const node = this.deps.missionSetupManager.currentCampaignNode;
    if (!node) return false;
    if (node.missionType === MissionType.Prologue) return true;
    const rules = this.deps.campaignManager.getState()?.rules;
    return rules?.deathRule === "Simulation" && rules.difficulty !== "Ironman";
  }

  /** Takes the casualties and used supplies out of the next squad. */
  private carryOverSquad(
    report: MissionReport,
    suppliesLeft?: GameState["squadInventory"],
  ) {
    const setup = this.deps.missionSetupManager;
    // Remove dead soldiers from active squad config (voidlock-1c0qz)
    const deadIds = new Set(
      report.soldierResults
        .filter((r) => r.status === "Dead")
        .map((r) => r.soldierId),
    );
    if (deadIds.size > 0) {
      setup.currentSquad.soldiers = setup.currentSquad.soldiers.filter(
        (s) => !s?.id || !deadIds.has(s.id),
      );
    }
    // What was used stays used, and cannot be refunded (voidlock-lhan4).
    if (suppliesLeft) setup.currentSquad.inventory = { ...suppliesLeft };
    if (deadIds.size > 0 || suppliesLeft) setup.saveCurrentConfig();
  }

  private onMissionComplete(
    report: MissionReport,
    finalState?: GameState,
  ) {
    Logger.info("Mission Complete!", report);

    // Clear tactical session state (ADR 0004)
    this.deps.gameClient.clearMissionData();

    // The prologue is the tutorial: losing it means playing it again, so it
    // leaves no trace in the campaign (voidlock-6arpg).
    const lostPrologue =
      report.result !== "Won" &&
      this.deps.missionSetupManager.currentCampaignNode?.missionType ===
        MissionType.Prologue;
    if (lostPrologue) {
      report.scrapGained = 0;
      report.intelGained = 0;
    }
    let squadRestored = lostPrologue;

    // Whoever survived the tutorial goes on to the next operation: a hurt
    // soldier would be left out of the squad (voidlock-2so7y).
    const wonPrologue =
      report.result === "Won" &&
      this.deps.missionSetupManager.currentCampaignNode?.missionType ===
        MissionType.Prologue;
    if (wonPrologue) {
      report.soldierResults?.forEach((result) => {
        if (result.status === "Wounded") result.status = "Healthy";
      });
    }

    // Update campaign state via manager
    if (report.nodeId !== "custom" && !lostPrologue) {
      const outcome = this.deps.campaignManager.processMissionResult(report);

      // A retried mission changes nothing: nobody is lost (voidlock-crz6t) and
      // nothing is used up.
      if (outcome !== "Retry") this.carryOverSquad(report, finalState?.squadInventory);
      else squadRestored = true;
    }
    const replayData = this.deps.gameClient.getReplayData();

    const rescued = (finalState?.stats.prologueRescues ?? 0) > 0;
    // Show the mission report before offering the campaign summary.
    const shown = this.navigationOrchestrator.switchScreenWithArgs({
      id: "debrief",
      isCampaign: false,
      updateHash: true,
      force: false,
      showArgs: [
        report,
        replayData?.unitStyle || this.deps.missionSetupManager.unitStyle,
        true,
        squadRestored,
        this.campaignLoss(report, squadRestored),
        rescued,
      ],
    });
    if (shown && rescued && wonPrologue) {
      this.deps.tutorialManager?.announce({
        id: "prologue_rescue_budget",
        text: t(I18nKeys.tutorial.prologue.rescue_budget, { amount: report.scrapGained }),
        duration: 4000,
      });
    }
  }

  private campaignLoss(
    report: MissionReport,
    squadRestored: boolean,
  ): CampaignLoss | undefined {
    const campaign = this.deps.campaignManager.getState();
    if (report.nodeId === "custom" || report.result === "Won" || !campaign) {
      return undefined;
    }
    return {
      ending: squadRestored
        ? "retry"
        : campaign.status === "Defeat" ? "campaign" : "squad",
      deathRule: campaign.rules.deathRule,
    };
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
