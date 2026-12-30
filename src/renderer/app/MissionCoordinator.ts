import { Renderer } from "@src/renderer/Renderer";
import type {
  GameState,
  MapDefinition,
  SquadConfig,
  MissionType,
  MapGeneratorType} from "@src/shared/types";
import {
  UnitState,
  EngineMode
} from "@src/shared/types";
import type { CampaignNode, MissionReport } from "@src/shared/campaign_types";
import { missionTuning } from "@src/engine/campaign/DifficultyPresets";
import { TimeUtility } from "@src/renderer/TimeUtility";
import { Logger } from "@src/shared/Logger";
import type { CampaignShell } from "@src/renderer/ui/CampaignShell";
import type { GameClient } from "@src/client/GameClient";
import type { ScreenManager } from "@src/renderer/ScreenManager";
import type { MenuController } from "@src/renderer/MenuController";
import type { CampaignManager } from "@src/renderer/campaign/CampaignManager";
import type { ThemeManager } from "@src/renderer/ThemeManager";
import type { AssetManager } from "@src/renderer/visuals/AssetManager";

import { ConfigManager } from "@src/renderer/ConfigManager";
import { MapCamera } from "@src/renderer/app/MapCamera";

export interface MissionCoordinatorConfig {
  campaignShell: CampaignShell;
  gameClient: GameClient;
  screenManager: ScreenManager;
  menuController: MenuController;
  campaignManager: CampaignManager;
  themeManager: ThemeManager;
  assetManager: AssetManager;
  onRendererCreated: (renderer: Renderer) => void;
}

/** Why a mission ended without a result. */
export type MissionFailureHandler = (
  kind: "start" | "simulation",
  detail?: string,
) => void;

export interface AbortMissionParams {
  currentGameState: GameState | null;
  currentCampaignNode: CampaignNode | null;
  currentSeed: number;
  currentSquad: SquadConfig;
  onAbortResolved: (report: MissionReport) => void;
}


export class MissionCoordinator {
  private debriefShown = false;
  private renderer: Renderer | null = null;
  private camera: MapCamera | null = null;
  private onFailure?: MissionFailureHandler;
  // One function for every launch, so a relaunch sends the same config.
  private reportStartFailure = (message: string) =>
    this.onFailure?.("start", message);

  private campaignShell: CampaignShell;
  private gameClient: GameClient;
  private screenManager: ScreenManager;
  private menuController: MenuController;
  private campaignManager: CampaignManager;
  private themeManager: ThemeManager;
  private assetManager: AssetManager;
  private onRendererCreated: (renderer: Renderer) => void;

  constructor(config: MissionCoordinatorConfig) {
    this.campaignShell = config.campaignShell;
    this.gameClient = config.gameClient;
    this.screenManager = config.screenManager;
    this.menuController = config.menuController;
    this.campaignManager = config.campaignManager;
    this.themeManager = config.themeManager;
    this.assetManager = config.assetManager;
    this.onRendererCreated = config.onRendererCreated;
  }

  /** True once the current mission has produced its report. */
  public isMissionOver(): boolean {
    return this.debriefShown;
  }

  /** Ends the mission on screen without a report. */
  public stopMission(): void {
    this.debriefShown = true;
    this.renderer?.destroy();
    this.renderer = null;
    this.gameClient.stop();
    this.gameClient.onStateUpdate(null);
  }

  public launchMission(
    config: {
      seed: number;
      mapGeneratorType: MapGeneratorType;
      staticMapData?: MapDefinition;
      fogOfWarEnabled: boolean;
      debugOverlayEnabled: boolean;
      agentControlEnabled: boolean;
      squadConfig: SquadConfig;
      missionType: MissionType;
      mapWidth: number;
      mapHeight: number;
      spawnPointCount: number;
      losOverlayEnabled: boolean;
      startingThreatLevel: number;
      baseEnemyCount: number;
      enemyGrowthPerMission: number;
      enemyRosterRank?: number;
      allowTacticalPause: boolean;
      campaignNode?: CampaignNode;
      skipDeployment: boolean;
      debugSnapshotInterval: number;
    },
    setupCallbacks: (report: MissionReport, state: GameState) => void,
    updateUI: (state: GameState) => void,
    syncSpeedUI: () => void,
    onFailure?: MissionFailureHandler,
  ) {
    const tsSlider = document.getElementById(
      "time-scale-slider",
    ) as HTMLInputElement;
    const initialTimeScale = tsSlider
      ? TimeUtility.sliderToScale(parseFloat(tsSlider.value))
      : 1.0;

    const missionDepth = config.campaignNode ? config.campaignNode.rank : 0;
    const globalConfig = ConfigManager.loadGlobal();

    this.campaignShell.hide();

    syncSpeedUI();
    this.setupGameClientCallbacks(config, setupCallbacks, updateUI, onFailure);

    this.gameClient.init({
      seed: config.seed,
      mapGeneratorType: config.mapGeneratorType,
      mapData: config.staticMapData,
      fogOfWarEnabled: config.fogOfWarEnabled,
      debugOverlayEnabled: config.debugOverlayEnabled,
      agentControlEnabled: config.agentControlEnabled,
      unitStyle: globalConfig.unitStyle,
      themeId: globalConfig.themeId,
      squadConfig: config.squadConfig,
      missionType: config.missionType,
      width: config.mapWidth,
      height: config.mapHeight,
      spawnPointCount: config.spawnPointCount,
      losOverlayEnabled: config.losOverlayEnabled,
      startingThreatLevel: config.startingThreatLevel,
      initialTimeScale,
      startPaused: false,
      allowTacticalPause: config.allowTacticalPause,
      mode: EngineMode.Simulation,
      commandLog: [],
      campaignNodeId: config.campaignNode?.id,
      targetTick: 0,
      baseEnemyCount: config.baseEnemyCount,
      enemyGrowthPerMission: config.enemyGrowthPerMission,
      missionDepth,
      enemyRosterRank: config.campaignNode
        ? undefined
        : Math.min(6, Math.max(0, Math.round(config.enemyRosterRank ?? 0))),
      nodeType: config.campaignNode?.type,
      startingPoints: undefined,
      tuning: config.campaignNode
        ? missionTuning(this.campaignManager.getState()?.rules, config.campaignNode)
        : undefined,
      bonusLootCount: config.campaignNode?.bonusLootCount || 0,
      skipDeployment: config.skipDeployment,
      debugSnapshots: globalConfig.debugSnapshots,
      debugSnapshotInterval: config.debugSnapshotInterval,
      onStartFailure: this.reportStartFailure,
    });

    this.screenManager.show("mission", true, !!config.campaignNode);
  }

  public setupGameClientCallbacks(
    config: { campaignNode?: CampaignNode },
    onMissionEnd: (report: MissionReport, state: GameState) => boolean | void,
    updateUI: (state: GameState) => void,
    onFailure?: MissionFailureHandler,
  ) {
    this.onFailure = onFailure;
    this.destroyRenderer();
    this.debriefShown = false;
    const rightPanel = document.getElementById("right-panel");
    if (rightPanel) rightPanel.innerHTML = "";
    this.menuController.reset();
    this.menuController.clearDiscoveryOrder();

    this.gameClient.onStateUpdate((state) => {
      if (!this.renderer) {
        const canvas = document.getElementById(
          "game-canvas",
        ) as HTMLCanvasElement;
        const container = document.getElementById("game-container");
        if (canvas) {
          this.renderer = new Renderer({
            canvas,
            themeManager: this.themeManager,
            assetManager: this.assetManager,
          });
          this.camera = container
            ? new MapCamera(container, canvas, this.renderer)
            : null;
          this.onRendererCreated(this.renderer);
        }
      }
      if (this.renderer) {
        this.renderer.setUnitStyle(
          ConfigManager.loadGlobal().unitStyle,
        );
        this.renderer.setOverlay(
          this.menuController.overlayOptions,
        );
        this.renderer.render(state);
        this.camera?.frame(state);
      }

      // The engine gave up. That is no defeat, so the HUD is not told and no
      // report is made (voidlock-p9v96).
      if (state.status === "Error") {
        if (!this.debriefShown) {
          this.debriefShown = true;
          onFailure?.("simulation");
        }
        return;
      }

      if (
        (state.status === "Won" || state.status === "Lost") &&
        !this.debriefShown
      ) {
        this.debriefShown = true;
        const report = this.generateMissionReport(
          state,
          config.campaignNode ?? null,
          state.seed,
        );
        onMissionEnd(report, state);
        this.destroyRenderer();
      }
      updateUI(state);
    });
  }

  public resumeMission(
    setupCallbacks: (report: MissionReport, state: GameState) => void,
    updateUI: (state: GameState) => void,
    syncSpeedUI: () => void,
    onCampaignNodeResolved: (node: CampaignNode | null) => void,
    onFailure?: MissionFailureHandler,
  ): boolean {
    const persisted = this.gameClient.loadPersistedMissionState();
    if (!persisted) return false;

    try {
      const { config, commandLog, targetTick } = persisted;

      let campaignNode: CampaignNode | null = null;
      if (config.campaignNodeId) {
        void this.campaignManager.load();
        const campaignState = this.campaignManager.getState();
        if (campaignState) {
          campaignNode =
            campaignState.nodes.find((n) => n.id === config.campaignNodeId) ??
            null;
        }
      }
      onCampaignNodeResolved(campaignNode);

      const initialTimeScale = config.initialTimeScale || 1.0;
      const allowTacticalPause = config.allowTacticalPause ?? true;
      const baseEnemyCount = config.baseEnemyCount ?? 3;
      const enemyGrowthPerMission = config.enemyGrowthPerMission ?? 1;
      const missionDepth = config.missionDepth ?? 0;
      const globalConfig = ConfigManager.loadGlobal();

      this.setupGameClientCallbacks(
        {
          campaignNode: campaignNode ?? undefined,
        },
        setupCallbacks,
        updateUI,
        onFailure,
      );

      this.gameClient.init({
        seed: config.seed,
        prngVersion: config.prngVersion,
        mapGeneratorType: config.mapGeneratorType,
        mapData: config.mapData,
        fogOfWarEnabled: config.fogOfWarEnabled,
        debugOverlayEnabled: config.debugOverlayEnabled,
        agentControlEnabled: config.agentControlEnabled,
        unitStyle: globalConfig.unitStyle,
        themeId: globalConfig.themeId,
        squadConfig: config.squadConfig,
        missionType: config.missionType,
        width: config.width,
        height: config.height,
        spawnPointCount: config.spawnPointCount,
        losOverlayEnabled: config.losOverlayEnabled,
        startingThreatLevel: config.startingThreatLevel,
        initialTimeScale,
        startPaused: false,
        allowTacticalPause,
        mode: EngineMode.Simulation,
        commandLog,
        campaignNodeId: config.campaignNodeId,
        targetTick,
        baseEnemyCount,
        enemyGrowthPerMission,
        missionDepth,
        enemyRosterRank: config.campaignNodeId
          ? undefined
          : Math.min(6, Math.max(0, Math.round(config.enemyRosterRank ?? 0))),
        nodeType: config.nodeType,
        startingPoints: undefined,
        tuning: config.tuning,
        bonusLootCount: config.bonusLootCount || 0,
        skipDeployment: config.skipDeployment ?? true,
        debugSnapshots: config.debugSnapshots,
        debugSnapshotInterval: config.debugSnapshotInterval || 0,
        onStartFailure: this.reportStartFailure,
      });

      syncSpeedUI();
      return true;
    } catch (e) {
      Logger.error("Failed to resume mission", e);
      // It would fail the same way on every load.
      this.gameClient.clearMissionData();
      onFailure?.("start", e instanceof Error ? e.message : String(e));
      return false;
    }
  }

  public abortMission(params: AbortMissionParams): void {
    const {
      currentGameState,
      currentCampaignNode,
      currentSeed,
      currentSquad,
      onAbortResolved,
    } = params;
    const report = this.generateAbortReport(
      currentGameState,
      currentCampaignNode,
      currentSeed,
      currentSquad,
    );
    this.debriefShown = true;
    onAbortResolved(report);

    this.destroyRenderer();

    this.gameClient.stop();
    this.gameClient.onStateUpdate(null);

    // Custom missions reset the speed slider; campaign flow keeps it
    // (debrief navigation is handled by onAbortResolved in both cases).
    if (!currentCampaignNode) {
      const tsSlider = document.getElementById(
        "time-scale-slider",
      ) as HTMLInputElement;
      const tsValue = document.getElementById("time-scale-value");
      if (tsSlider) {
        tsSlider.value = "50";
        if (tsValue) tsValue.textContent = "1.0";
      }
    }
  }

  public generateMissionReport(
    state: GameState,
    node: CampaignNode | null,
    seed: number,
  ): MissionReport {
    return {
      nodeId: node ? node.id : "custom",
      seed,
      result: state.status === "Won" ? "Won" : "Lost",
      aliensKilled: state.stats.aliensKilled,
      scrapGained: state.stats.scrapGained,
      intelGained: state.status === "Won" ? 5 : 0,
      timeSpent: state.t,
      soldierResults: state.units.map((u) => ({
        soldierId: u.id,
        name: u.name,
        tacticalNumber: u.tacticalNumber,
        xpBefore: 0,
        xpGained: 0,
        kills: u.kills,
        promoted: false,
        status:
          u.state === UnitState.Dead
            ? "Dead"
            : u.hp < u.maxHp
              ? "Wounded"
              : "Healthy",
        extracted: u.state === UnitState.Extracted,
        killedBy: u.killedBy,
        diedAt: u.diedAt,
        recoveryTime: 0,
        healthLost: u.maxHp - u.hp,
        isVip: u.archetypeId === "vip",
      })),
    };
  }

  private generateAbortReport(
    state: GameState | null,
    node: CampaignNode | null,
    seed: number,
    squadConfig: SquadConfig,
  ): MissionReport {
    if (state) {
      return {
        nodeId: node ? node.id : "custom",
        seed,
        result: "Lost",
        aliensKilled: state.stats.aliensKilled,
        scrapGained: state.stats.scrapGained,
        intelGained: 0,
        timeSpent: state.t,
        soldierResults: state.units.map((u) => ({
          soldierId: u.id,
          name: u.name,
          tacticalNumber: u.tacticalNumber,
          xpBefore: 0,
          xpGained: 0,
          kills: u.kills,
          promoted: false,
          // An abort loses everyone who has not got out.
          status:
            u.state !== UnitState.Extracted
              ? "Dead"
              : u.hp < u.maxHp
                ? "Wounded"
                : "Healthy",
          extracted: u.state === UnitState.Extracted,
          killedBy: u.killedBy,
          diedAt: u.diedAt,
          recoveryTime: 0,
          healthLost: u.maxHp - u.hp,
          isVip: u.archetypeId === "vip",
        })),
      };
    }

    // Fallback if no game state
    return {
      nodeId: node ? node.id : "custom",
      seed,
      result: "Lost",
      aliensKilled: 0,
      scrapGained: 0,
      intelGained: 0,
      timeSpent: 0,
      soldierResults: squadConfig.soldiers.map((s) => ({
        soldierId: s.id ?? `unknown-${s.archetypeId}`,
        name: s.name,
        tacticalNumber: s.tacticalNumber,
        xpBefore: 0,
        xpGained: 0,
        kills: 0,
        promoted: false,
        status: "Dead",
        extracted: false,
        recoveryTime: 0,
        isVip: s.archetypeId === "vip",
      })),
    };
  }
  private destroyRenderer() {
    this.camera?.destroy();
    this.camera = null;
    this.renderer?.destroy();
    this.renderer = null;
  }
}
