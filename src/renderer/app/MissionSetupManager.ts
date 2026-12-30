import { campaignSectorLabel } from "@src/renderer/campaign/sectorNumber";
import { DIRECTOR_EXPANSION_ROSTER, EnemyIntroductionRules } from "@src/content/libraries";
import { enemyName } from "@src/renderer/i18n/enemyName";
import { toSquadSoldier } from "@src/renderer/utils/squadSoldier";
import type {
  MapGeneratorType,
  SquadConfig,
  MapDefinition} from "@src/shared/types";
import {
  MissionType
} from "@src/shared/types";
import { isReadyRoomTutorial } from "@src/renderer/controllers/tutorialStage";
import type {
  CampaignNode,
  CampaignState} from "@src/shared/campaign_types";
import {
  calculateMapSize,
  calculateSpawnPoints,
} from "@src/shared/campaign_types";
import type { GameConfig } from "@src/renderer/ConfigManager";
import { ConfigManager } from "@src/renderer/ConfigManager";
import { DEFAULT_CUSTOM_WAVE_GROWTH } from "@src/renderer/customMissionDefaults";
import { MapUtility } from "@src/renderer/MapUtility";
import { minimumMapSize } from "@src/renderer/app/mapSizeLimits";
import { MapSchemaValidator } from "@src/shared/validation/MapSchemaValidator";
import { MapFactory } from "@src/engine/map/MapFactory";
import { NameGenerator } from "@src/shared/utils/NameGenerator";
import { PRNG } from "@src/shared/PRNG";
import { ArchetypeLibrary } from "@src/shared/types/units";
import type { CampaignManager } from "@src/renderer/campaign/CampaignManager";
import type { ThemeManager } from "@src/renderer/ThemeManager";
import type { ModalService } from "@src/renderer/ui/ModalService";
import { Logger } from "@src/shared/Logger";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { difficultyName } from "@src/renderer/screens/campaign/difficultyName";

export class MissionSetupManager {
  public fogOfWarEnabled = ConfigManager.getDefault().fogOfWarEnabled;
  /** The Settings screen's setting itself, so the two cannot differ. */
  public get debugOverlayEnabled(): boolean {
    return ConfigManager.loadGlobal().debugOverlayEnabled;
  }
  public set debugOverlayEnabled(enabled: boolean) {
    ConfigManager.saveGlobal({ ...ConfigManager.loadGlobal(), debugOverlayEnabled: enabled });
  }
  public losOverlayEnabled = false;
  public agentControlEnabled = ConfigManager.getDefault().agentControlEnabled;
  public manualDeployment = ConfigManager.getDefault().manualDeployment;
  public debugSnapshotInterval =
    ConfigManager.getDefault().debugSnapshotInterval;
  public allowTacticalPause = true;
  public unitStyle = ConfigManager.loadGlobal().unitStyle;

  public currentMapWidth = ConfigManager.getDefault().mapWidth;
  public currentMapHeight = ConfigManager.getDefault().mapHeight;
  /** The generator the map size was last checked against. */
  private limitedGenerator?: MapGeneratorType;
  public currentSeed: number = ConfigManager.getDefault().lastSeed;
  public currentThemeId: string = ConfigManager.loadGlobal().themeId;
  public currentMapGeneratorType: MapGeneratorType =
    ConfigManager.getDefault().mapGeneratorType;
  public currentMissionType: MissionType =
    ConfigManager.getDefault().missionType;
  public currentStaticMapData: MapDefinition | undefined = undefined;
  public currentSquad: SquadConfig = ConfigManager.getDefault().squadConfig;
  public currentSpawnPointCount = ConfigManager.getDefault().spawnPointCount;
  public currentCampaignNode: CampaignNode | null = null;
  /** Whose setup is in memory, and so which store a save without a node goes to. */
  private holdsCampaignConfig = false;

  public startingThreatLevel = 0;
  public baseEnemyCount = 3;
  public enemyGrowthPerMission = DEFAULT_CUSTOM_WAVE_GROWTH;
  public enemyRosterRank = 0;
  public bonusLootCount = 0;

  private isAttached = false;

  public isCampaign(): boolean {
    return this.currentCampaignNode !== null;
  }

  constructor(
    private campaignManager: CampaignManager,
    private themeManager: ThemeManager,
    private modalService: ModalService,
  ) {}

  public rehydrateCampaignNode(): boolean {
    const config = ConfigManager.loadCampaign();
    if (config?.campaignNodeId) {
      const state = this.campaignManager.getState();
      if (state) {
        const node = state.nodes.find((n) => n.id === config.campaignNodeId);
        if (node && this.campaignManager.canEnterNode(node.id)) {
          this.currentCampaignNode = node;
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Attaches event listeners to the DOM elements.
   * This should be called once when the Mission Setup screen is initialized.
   */
  public attachEventListeners() {
    if (this.isAttached) return;

    const addListener = <T extends HTMLElement>(id: string, event: string, handler: (el: T) => void) => {
      const el = document.getElementById(id) as T | null;
      if (el) {
        el.addEventListener(event, () => handler(el));
      }
    };

    addListener("map-seed", "input", (el: HTMLInputElement) => {
      this.currentSeed = parseInt(el.value) || 0;
    });
    addListener("map-width", "input", (el: HTMLInputElement) => {
      this.currentMapWidth = parseInt(el.value) || 10;
    });
    addListener("map-height", "input", (el: HTMLInputElement) => {
      this.currentMapHeight = parseInt(el.value) || 10;
    });
    // Once the player leaves the field: typing "12" passes through "1".
    addListener("map-width", "change", () => {
      this.applyMapLimits();
      this.updateMapSizeInputs();
    });
    addListener("map-height", "change", () => {
      this.applyMapLimits();
      this.updateMapSizeInputs();
    });
    addListener("map-spawn-points", "input", (el: HTMLInputElement) => {
      this.currentSpawnPointCount = parseInt(el.value) || 1;
      this.syncUI(); // Update display value
    });
    addListener("map-generator-type", "change", (el: HTMLSelectElement) => {
      this.currentMapGeneratorType = el.value as MapGeneratorType;
      // syncUI sends this event too, also while a size is still being typed.
      if (this.currentMapGeneratorType !== this.limitedGenerator) {
        this.applyMapLimits();
        this.updateMapSizeInputs();
      }
    });
    addListener("mission-type", "change", (el: HTMLSelectElement) => {
      this.currentMissionType = el.value as MissionType;
    });
    addListener("map-base-enemies", "input", (el: HTMLInputElement) => {
      this.baseEnemyCount = parseInt(el.value) || 0;
      this.syncUI();
    });
    addListener("map-enemy-growth", "input", (el: HTMLInputElement) => {
      this.enemyGrowthPerMission = parseFloat(el.value) || 0;
      this.syncUI();
    });
    addListener("map-starting-threat", "input", (el: HTMLInputElement) => {
      this.startingThreatLevel = parseInt(el.value) || 0;
      this.syncUI();
    });
    addListener("map-campaign-depth", "input", (el: HTMLInputElement) => {
      const sector = parseInt(el.value, 10) || 1;
      this.enemyRosterRank = Math.min(6, Math.max(0, sector - 1));
      this.updateDepthInput();
    });

    const addToggleListener = (id: string, prop: keyof this) => {
      addListener(id, "change", (el: HTMLInputElement) => {
        (this as unknown as Record<string, boolean>)[prop as string] = el.checked;
      });
    };

    addToggleListener("toggle-debug-overlay", "debugOverlayEnabled");
    addToggleListener("toggle-los-overlay", "losOverlayEnabled");
    addToggleListener("toggle-agent-control", "agentControlEnabled");
    addToggleListener("toggle-manual-deployment", "manualDeployment");
    addToggleListener("toggle-allow-tactical-pause", "allowTacticalPause");

    this.isAttached = true;
  }

  public prepareMissionSetup(
    node: CampaignNode,
    size: number,
    spawnPoints: number,
  ) {
    this.currentCampaignNode = node;
    this.currentSeed = node.mapSeed;

    this.loadAndApplyConfig(true);

    this.currentSeed = node.mapSeed;
    this.currentMapWidth = size;
    this.currentMapHeight = size;
    this.currentSpawnPointCount = spawnPoints;

    this.syncUI();
    this.saveCurrentConfig();
  }

  private applyCampaignRules() {
    const campaignState = this.campaignManager.getState();
    if (!campaignState) return;
    if (campaignState.rules.allowTacticalPause !== undefined) {
      this.allowTacticalPause = campaignState.rules.allowTacticalPause;
    }
    if (campaignState.rules.mapGeneratorType !== undefined) {
      this.currentMapGeneratorType = campaignState.rules.mapGeneratorType;
    }
    if (campaignState.rules.baseEnemyCount !== undefined) {
      this.baseEnemyCount = campaignState.rules.baseEnemyCount;
    }
    if (campaignState.rules.enemyGrowthPerMission !== undefined) {
      this.enemyGrowthPerMission = campaignState.rules.enemyGrowthPerMission;
    }
  }

  public saveCurrentConfig() {
    Logger.debug("[MissionSetupManager] saveCurrentConfig, hasNode:", !!this.currentCampaignNode);
    
    if (this.currentCampaignNode) {
      this.applyCampaignRules();
    }

    // Whatever is launched or saved, the generator must be able to build it.
    const minimum = minimumMapSize(this.currentMapGeneratorType);

    const config: GameConfig = {
      mapWidth: Math.max(minimum, this.currentMapWidth),
      mapHeight: Math.max(minimum, this.currentMapHeight),
      spawnPointCount: Math.max(1, this.currentSpawnPointCount),
      fogOfWarEnabled: this.fogOfWarEnabled,
      debugOverlayEnabled: this.debugOverlayEnabled,
      losOverlayEnabled: this.losOverlayEnabled,
      agentControlEnabled: this.agentControlEnabled,
      manualDeployment: this.manualDeployment,
      allowTacticalPause: this.allowTacticalPause,
      mapGeneratorType: this.currentMapGeneratorType,
      missionType: this.currentMissionType,
      lastSeed: this.currentSeed,
      squadConfig: this.currentSquad,
      startingThreatLevel: this.startingThreatLevel,
      baseEnemyCount: this.baseEnemyCount,
      enemyGrowthPerMission: this.enemyGrowthPerMission,
      enemyRosterRank: this.currentCampaignNode ? 0 : this.enemyRosterRank,
      debugSnapshotInterval: this.debugSnapshotInterval,
      campaignNodeId: this.currentCampaignNode?.id,
      bonusLootCount: this.currentCampaignNode?.bonusLootCount || 0,
    };

    const global = {
      ...ConfigManager.loadGlobal(),
      unitStyle: this.unitStyle,
      themeId: this.currentThemeId,
    };

    if (this.currentCampaignNode || this.holdsCampaignConfig) {
      if (typeof ConfigManager.saveCampaign === "function") {
        ConfigManager.saveCampaign(config, global);
      }
    } else {
      if (typeof ConfigManager.saveCustom === "function") {
        ConfigManager.saveCustom(config, global);
      }
    }

    return { ...config, ...global };
  }

  public loadAndApplyConfig(isCampaign: boolean = false) {
    this.holdsCampaignConfig = isCampaign;
    const global = ConfigManager.loadGlobal();
    this.unitStyle = global.unitStyle;
    this.currentThemeId = global.themeId;

    const config = isCampaign ? ConfigManager.loadCampaign() : ConfigManager.loadCustom();
    if (config) {
      this.applyConfigValues(config, global, isCampaign);
    } else {
      this.applyDefaultValues(global, isCampaign);
    }

    this.themeManager.setTheme(this.currentThemeId);

    if (isCampaign) {
      this.applyCampaignStateOverrides();
    } else {
      this.hydrateCustomSoldiers();
    }

    this.syncUI(isCampaign);
  }

  private applyConfigValues(config: GameConfig, global: { debugSnapshotInterval: number }, isCampaign: boolean) {
    this.currentMapWidth = config.mapWidth;
    this.currentMapHeight = config.mapHeight;
    this.currentSpawnPointCount = config.spawnPointCount || 1;
    this.fogOfWarEnabled = config.fogOfWarEnabled;
    this.losOverlayEnabled = config.losOverlayEnabled || false;
    this.agentControlEnabled = config.agentControlEnabled;
    this.manualDeployment = config.manualDeployment || false;
    this.debugSnapshotInterval = config.debugSnapshotInterval ?? global.debugSnapshotInterval;
    this.allowTacticalPause = config.allowTacticalPause ?? true;
    this.currentMapGeneratorType = config.mapGeneratorType;
    this.currentMissionType = config.missionType || MissionType.Default;
    this.currentSeed = (isCampaign && this.currentCampaignNode)
      ? this.currentCampaignNode.mapSeed
      : config.lastSeed;
    this.startingThreatLevel = config.startingThreatLevel || 0;
    this.baseEnemyCount = config.baseEnemyCount ?? 3;
    this.enemyGrowthPerMission = config.enemyGrowthPerMission ?? DEFAULT_CUSTOM_WAVE_GROWTH;
    this.enemyRosterRank = isCampaign
      ? 0
      : Math.min(6, Math.max(0, Math.round(config.enemyRosterRank ?? 0)));
    this.bonusLootCount = config.bonusLootCount || 0;
    
    if (config.squadConfig) {
      this.currentSquad = config.squadConfig;
    }
    this.applyMapLimits();
  }

  private applyMapLimits() {
    this.limitedGenerator = this.currentMapGeneratorType;
    const minimum = minimumMapSize(this.currentMapGeneratorType);
    this.currentMapWidth = Math.max(minimum, this.currentMapWidth);
    this.currentMapHeight = Math.max(minimum, this.currentMapHeight);
    this.currentSpawnPointCount = Math.max(1, this.currentSpawnPointCount);
  }

  private applyDefaultValues(global: { debugSnapshotInterval: number }, isCampaign: boolean) {
    const defaults = ConfigManager.getDefault();
    this.currentMapWidth = defaults.mapWidth;
    this.currentMapHeight = defaults.mapHeight;
    this.currentSpawnPointCount = defaults.spawnPointCount;
    this.fogOfWarEnabled = defaults.fogOfWarEnabled;
    this.losOverlayEnabled = defaults.losOverlayEnabled;
    this.agentControlEnabled = defaults.agentControlEnabled;
    this.manualDeployment = defaults.manualDeployment;
    this.debugSnapshotInterval = global.debugSnapshotInterval;
    this.allowTacticalPause = defaults.allowTacticalPause;
    this.currentMapGeneratorType = defaults.mapGeneratorType;
    this.currentMissionType = defaults.missionType;
    this.currentSeed = (isCampaign && this.currentCampaignNode)
      ? this.currentCampaignNode.mapSeed
      : defaults.lastSeed;
    this.currentSquad = structuredClone(defaults.squadConfig);
    this.startingThreatLevel = defaults.startingThreatLevel;
    this.baseEnemyCount = defaults.baseEnemyCount;
    this.enemyGrowthPerMission = defaults.enemyGrowthPerMission;
    this.enemyRosterRank = 0;
    this.bonusLootCount = defaults.bonusLootCount;
    this.applyMapLimits();
  }

  private applyCampaignStateOverrides() {
    const state = this.campaignManager.getState();
    if (!state) return;

    if (state.rules.mapGeneratorType) {
      this.currentMapGeneratorType = state.rules.mapGeneratorType;
    }
    if (state.rules.allowTacticalPause !== undefined) {
      this.allowTacticalPause = state.rules.allowTacticalPause;
    }

    if (this.currentCampaignNode) {
      this.applyCampaignNodeOverrides(state);
    }

    this.leaveTutorial(state);
    this.syncCampaignSquad(state);
    this.fillSecondSlot(state);
  }

  /**
   * The saved setup still names the tutorial mission after it is over. With no
   * node chosen, as in a hub opened from the map, it must not stay in it.
   */
  private leaveTutorial(state: CampaignState) {
    if (
      !this.currentCampaignNode &&
      this.currentMissionType === MissionType.Prologue &&
      ((state.history?.length ?? 0) > 0 || state.rules.skipPrologue)
    ) {
      this.currentMissionType = MissionType.Default;
    }
  }

  private applyCampaignNodeOverrides(state: CampaignState) {
    if (!this.currentCampaignNode) return;
    const growthRate = state.rules?.mapGrowthRate ?? 1.0;
    this.currentMapWidth = calculateMapSize(this.currentCampaignNode.rank, growthRate);
    this.currentMapHeight = this.currentMapWidth;
    this.currentSpawnPointCount = calculateSpawnPoints(this.currentMapWidth);
    this.currentSeed = this.currentCampaignNode.mapSeed;
    this.currentMissionType = this.currentCampaignNode.missionType || MissionType.Default;
  }

  private syncCampaignSquad(state: CampaignState) {
    const isPrologue = this.currentMissionType === MissionType.Prologue;
    const hasNonCampaignSoldiers = this.currentSquad.soldiers.some((s) => s && !s.id);
    if (!hasNonCampaignSoldiers) this.refreshCampaignSquad(state);
    if (this.currentSquad.soldiers.length === 0 || hasNonCampaignSoldiers || isPrologue) {
      // Only the healthy can be deployed (voidlock-npslx).
      const active = state.roster
        .filter((s) => s.status === "Healthy")
        .slice(0, isPrologue ? 1 : 4);
      this.currentSquad.soldiers = active.map((s) => this.fieldSoldier(s));
    }
  }

  private fieldSoldier(s: CampaignState["roster"][number]) {
    return { ...toSquadSoldier(s), status: s.status };
  }

  /**
   * The mission after the tutorial is played by two: the survivor and the first
   * other healthy soldier. Its hub is locked, so the player cannot add them.
   */
  private fillSecondSlot(state: CampaignState) {
    const node = this.currentCampaignNode;
    if (!node || node.type === "Shop" || !isReadyRoomTutorial(state)) return;
    const squad = this.currentSquad.soldiers.slice(0, 2);
    const next = state.roster.find(
      (s) => s.status === "Healthy" && !squad.some((m) => m.id === s.id),
    );
    if (squad.length < 2 && next) squad.push(this.fieldSoldier(next));
    this.currentSquad.soldiers = squad;
  }

  /** Brings the chosen soldiers up to date and drops those who cannot fight. */
  private refreshCampaignSquad(state: CampaignState) {
    this.currentSquad.soldiers = this.currentSquad.soldiers.filter((s) => {
      if (!s?.id) return true;
      const rs = state.roster.find((r) => r.id === s.id);
      if (rs?.status !== "Healthy") return false;
      Object.assign(s, this.fieldSoldier(rs));
      return true;
    });
  }

  private hydrateCustomSoldiers() {
    this.currentSquad.soldiers.forEach((s, slot) => {
      // Ensure custom soldiers do not have campaign IDs to prevent state leakage (ADR 0039)
      delete s.id;
      if (s.name) return;
      const arch = ArchetypeLibrary[s.archetypeId];
      if (!arch) return;
      s.name = NameGenerator.generate(new PRNG(this.currentSeed + slot));
      s.hp = arch.baseHp;
      s.maxHp = arch.baseHp;
      s.soldierAim = arch.soldierAim;
      s.rightHand = s.rightHand || arch.rightHand;
      s.leftHand = s.leftHand || arch.leftHand;
      s.body = s.body || arch.body;
      s.feet = s.feet || arch.feet;
    });
  }

  /**
   * Synchronizes the DOM elements with the current internal state.
   * This is a write-only operation to the DOM.
   */
  public syncUI(isCampaignOverride?: boolean) {
    const isCampaign = isCampaignOverride ?? this.isCampaign();
    
    this.updateContextHeader(isCampaign);
    this.updateSetupUIVisibility(isCampaign);
    this.updateMapSelectors();
    this.updateMapSizeInputs();
    this.updateEnemyInputs();
    this.updateToggleInputs();

    const mapGenSelect = document.getElementById("map-generator-type") as HTMLSelectElement;
    if (mapGenSelect) mapGenSelect.dispatchEvent(new Event("change"));
  }

  private updateContextHeader(isCampaign: boolean) {
    const contextHeader = document.getElementById("mission-setup-context");
    if (!contextHeader) return;
    if (isCampaign) {
      const state = this.campaignManager.getState();
      if (state) {
        const missionNum = state.history.length + 1;
        contextHeader.textContent = t(I18nKeys.mission.setup.campaign_status, {
          difficulty: difficultyName(state.rules.difficulty),
          mission: missionNum.toString(),
          sector: campaignSectorLabel(state, this.currentCampaignNode),
        });
      }
    } else {
      contextHeader.textContent = t(I18nKeys.mission.setup.custom_sim);
    }
  }

  private updateSetupUIVisibility(isCampaign: boolean) {
    const mapConfigSection = document.getElementById("map-config-section");
    if (mapConfigSection) mapConfigSection.style.display = isCampaign ? "none" : "block";
    const setupTitle = document.getElementById("mission-setup-title");
    if (setupTitle) setupTitle.textContent = isCampaign ? t(I18nKeys.mission.setup.mission_briefing) : t(I18nKeys.mission.setup.mission_config);
    const equipmentBtn = document.getElementById("btn-goto-equipment");
    if (equipmentBtn) equipmentBtn.style.display = isCampaign ? "none" : "block";
  }

  private updateMapSelectors() {
    const missionSelect = document.getElementById("mission-type") as HTMLSelectElement;
    if (missionSelect) missionSelect.value = this.currentMissionType;
    const mapSeedInput = document.getElementById("map-seed") as HTMLInputElement;
    if (mapSeedInput) mapSeedInput.value = (this.currentSeed ?? 0).toString();
    const mapGenSelect = document.getElementById("map-generator-type") as HTMLSelectElement;
    if (mapGenSelect) mapGenSelect.value = this.currentMapGeneratorType;
  }

  private updateMapSizeInputs() {
    const wInput = document.getElementById("map-width") as HTMLInputElement;
    const hInput = document.getElementById("map-height") as HTMLInputElement;
    const spInput = document.getElementById("map-spawn-points") as HTMLInputElement;
    const threatInput = document.getElementById("map-starting-threat") as HTMLInputElement;

    const minimum = String(minimumMapSize(this.currentMapGeneratorType));
    if (wInput) wInput.min = minimum;
    if (hInput) hInput.min = minimum;
    if (wInput) wInput.value = (this.currentMapWidth ?? 10).toString();
    if (hInput) hInput.value = (this.currentMapHeight ?? 10).toString();
    if (spInput) {
      spInput.value = (this.currentSpawnPointCount ?? 1).toString();
      const spVal = document.getElementById("map-spawn-points-value");
      if (spVal) spVal.textContent = spInput.value;
    }
    if (threatInput) {
      threatInput.value = (this.startingThreatLevel ?? 0).toString();
      const threatVal = document.getElementById("map-starting-threat-value");
      if (threatVal) threatVal.textContent = threatInput.value;
    }
  }

  private updateEnemyInputs() {
    const baseEnemiesInput = document.getElementById("map-base-enemies") as HTMLInputElement;
    if (baseEnemiesInput) {
      baseEnemiesInput.value = (this.baseEnemyCount ?? 3).toString();
      const valDisp = document.getElementById("map-base-enemies-value");
      if (valDisp) valDisp.textContent = baseEnemiesInput.value;
    }
    const growthInput = document.getElementById("map-enemy-growth") as HTMLInputElement;
    if (growthInput) {
      growthInput.value = (this.enemyGrowthPerMission ?? DEFAULT_CUSTOM_WAVE_GROWTH).toString();
      const valDisp = document.getElementById("map-enemy-growth-value");
      if (valDisp) valDisp.textContent = growthInput.value;
    }
    this.updateDepthInput();
  }

  public updateDepthInput() {
    const rank = Math.min(6, Math.max(0, Math.round(this.enemyRosterRank ?? 0)));
    const sector = rank + 1;
    const sectorText = t(I18nKeys.screen.mission_setup.campaign_depth_sector, { sector });
    const depthInput = document.getElementById("map-campaign-depth") as HTMLInputElement | null;
    if (depthInput) {
      depthInput.value = String(sector);
      depthInput.setAttribute("aria-valuetext", sectorText);
    }
    const valDisp = document.getElementById("map-campaign-depth-value");
    if (valDisp) valDisp.textContent = sectorText;
    const help = document.getElementById("map-campaign-depth-help");
    if (help) help.textContent = this.formatDepthHelp(rank);
  }

  private formatDepthHelp(rank: number): string {
    const allowed = DIRECTOR_EXPANSION_ROSTER.filter((type) => {
      const rule = EnemyIntroductionRules[type];
      return rule && rank >= rule.minRank;
    });
    if (allowed.length === 0) {
      return t(I18nKeys.screen.mission_setup.campaign_depth_original_only);
    }
    const parts = [
      t(I18nKeys.screen.mission_setup.campaign_depth_adds, {
        enemies: allowed.map(enemyName).join(", "),
      }),
    ];
    for (const type of allowed) {
      if (EnemyIntroductionRules[type]?.needsSentry) {
        parts.push(
          t(I18nKeys.screen.mission_setup.campaign_depth_sentry_note, {
            enemy: enemyName(type),
          }),
        );
      }
    }
    return parts.join(" ");
  }

  private updateToggleInputs() {
    const setCheckbox = (id: string, value: boolean) => {
      const el = document.getElementById(id) as HTMLInputElement;
      if (el) el.checked = value;
    };
    setCheckbox("toggle-debug-overlay", this.debugOverlayEnabled);
    setCheckbox("toggle-los-overlay", this.losOverlayEnabled);
    setCheckbox("toggle-agent-control", this.agentControlEnabled);
    setCheckbox("toggle-manual-deployment", this.manualDeployment);
    setCheckbox("toggle-allow-tactical-pause", this.allowTacticalPause);
  }

  public async loadStaticMap(json: string) {
    try {
      const parsed = JSON.parse(json);
      const validation = MapSchemaValidator.validate(parsed);
      if (!validation.success) {
        await this.modalService.alert(
          t(I18nKeys.mission.setup.invalid_map_format, { error: validation.error }),
        );
        return;
      }
      this.currentStaticMapData = MapUtility.importStaticMap(
        parsed,
        validation.data as MapDefinition,
      );
      await this.modalService.alert(t(I18nKeys.mission.setup.static_map_loaded));
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      await this.modalService.alert(t(I18nKeys.mission.setup.error_loading_map, { message }));
    }
  }

  public uploadStaticMap(file: File) {
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(ev.target?.result as string);
        const validation = MapSchemaValidator.validate(parsed);
        if (!validation.success) {
          await this.modalService.alert(
            t(I18nKeys.mission.setup.invalid_map_format, { error: validation.error }),
          );
          return;
        }
        this.currentStaticMapData = MapUtility.importStaticMap(
          parsed,
          validation.data as MapDefinition,
        );
        await this.modalService.alert(t(I18nKeys.mission.setup.static_map_loaded_file));
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        await this.modalService.alert(t(I18nKeys.mission.setup.invalid_file, { message }));
      }
    };
    reader.onerror = () => {
      console.error("Failed to read static map file:", reader.error);
      const message = reader.error?.message ?? "file read error";
      void this.modalService.alert(t(I18nKeys.mission.setup.invalid_file, { message }));
    };
    reader.readAsText(file);
  }

  public async convertAscii(ascii: string) {
    try {
      if (ascii) {
        this.currentStaticMapData = MapFactory.fromAscii(ascii);
      }
      await this.modalService.alert(t(I18nKeys.mission.setup.ascii_map_converted));
    } catch (_e) {
      await this.modalService.alert(t(I18nKeys.mission.setup.invalid_ascii));
    }
  }
}
