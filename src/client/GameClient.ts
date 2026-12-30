import type {
  MapDefinition,
  Command,
  GameState,
  WorkerMessage,
  MainMessage,
  ReplayData,
  RecordedCommand,
  SquadConfig,
  CommandLogEntry,
  MapGenerationConfig,
  CampaignNodeType,
  CoreEngineConfig} from "@src/shared/types";
import {
  MapGeneratorType,
  UnitStyle,
  MissionType,
  CommandType,
  EngineMode,
} from "@src/shared/types";
import type { MissionTuning } from "@src/shared/campaign_types";
import type { MapFactory } from "@src/engine/map/MapFactory";
import { Logger } from "@src/shared/Logger";
import { PRNG_VERSION } from "@src/shared/PRNG";
import type { StorageProvider } from "@src/engine/persistence/StorageProvider";
import { LocalStorageProvider } from "@src/engine/persistence/LocalStorageProvider";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";

// Factory type for creating MapFactory instances based on config
type MapGeneratorFactory = (config: MapGenerationConfig) => MapFactory;

// Mission persistence keys, owned by GameClient and stored through the
// injected StorageProvider (voidlock-8ge53).
export const MISSION_CONFIG_KEY = "voidlock_mission_config";
export const MISSION_LOG_KEY = "voidlock_mission_log";
export const MISSION_TICK_KEY = "voidlock_mission_tick";

export interface GameClientInitConfig {
  seed: number;
  /** Set from a save or replay; a new mission takes the current one. */
  prngVersion?: number;
  mapGeneratorType: MapGeneratorType;
  mapData?: MapDefinition;
  fogOfWarEnabled?: boolean;
  debugOverlayEnabled?: boolean;
  agentControlEnabled?: boolean;
  unitStyle?: UnitStyle;
  themeId?: string;
  squadConfig?: SquadConfig;
  missionType?: MissionType;
  width?: number;
  height?: number;
  spawnPointCount?: number;
  losOverlayEnabled?: boolean;
  startingThreatLevel?: number;
  initialTimeScale?: number;
  startPaused?: boolean;
  allowTacticalPause?: boolean;
  mode?: EngineMode;
  commandLog?: CommandLogEntry[];
  campaignNodeId?: string;
  targetTick?: number;
  baseEnemyCount?: number;
  enemyGrowthPerMission?: number;
  missionDepth?: number;
  enemyRosterRank?: number;
  nodeType?: CampaignNodeType;
  startingPoints?: number;
  tuning?: MissionTuning;
  bonusLootCount?: number;
  skipDeployment?: boolean;
  debugSnapshots?: boolean;
  debugSnapshotInterval?: number;
  initialSnapshots?: GameState[];
  /** Called once if the worker fails before it reports any state. */
  onStartFailure?: (message: string) => void;
}

export interface MissionConfig {
  seed: number;
  prngVersion?: number;
  mapGeneratorType: MapGeneratorType;
  mapData?: MapDefinition;
  fogOfWarEnabled: boolean;
  debugOverlayEnabled: boolean;
  agentControlEnabled: boolean;
  squadConfig: SquadConfig;
  missionType: MissionType;
  width: number;
  height: number;
  spawnPointCount: number;
  losOverlayEnabled: boolean;
  startingThreatLevel: number;
  baseEnemyCount: number;
  enemyGrowthPerMission: number;
  missionDepth: number;
  enemyRosterRank?: number;
  initialTimeScale: number;
  startPaused: boolean;
  allowTacticalPause: boolean;
  campaignNodeId?: string;
  nodeType?: CampaignNodeType;
  tuning?: MissionTuning;
  bonusLootCount: number;
  skipDeployment: boolean;
  // Not persisted historically; optional so resume reads them as undefined.
  debugSnapshots?: boolean;
  debugSnapshotInterval?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Checks the parts of a saved config that the mission cannot start without. */
function isMissionConfig(value: unknown): value is MissionConfig {
  return (
    isRecord(value) &&
    Number.isFinite(value.seed) &&
    typeof value.mapGeneratorType === "string" &&
    isRecord(value.squadConfig) &&
    Array.isArray(value.squadConfig.soldiers)
  );
}

function isCommandLog(value: unknown): value is CommandLogEntry[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        isRecord(entry) &&
        Number.isFinite(entry.tick) &&
        isRecord(entry.command) &&
        typeof entry.command.type === "string",
    )
  );
}

export class GameClient {
  private worker: Worker;
  private mainListener: ((state: GameState) => void) | null = null;
  private extraListeners: ((state: GameState) => void)[] = [];
  private mapGeneratorFactory: MapGeneratorFactory;
  private storage: StorageProvider;
  private isStopped: boolean = false;
  private currentSessionId: string | null = null;

  // Replay State
  private initialSeed: number = 0;
  private initialPrngVersion: number = PRNG_VERSION;
  private initialMap: MapDefinition | null = null;
  private initialSquadConfig: SquadConfig | null = null;
  private initialMissionType: MissionType = MissionType.Default;
  private initialNodeType?: CampaignNodeType;
  private initialCampaignNodeId?: string;
  private initialMissionDepth: number = 0;
  private initialEnemyRosterRank?: number;
  private initialBaseEnemyCount: number = 3;
  private initialEnemyGrowthPerMission: number = 1;
  private initialStartingPoints?: number;
  private initialTuning?: MissionTuning;
  private initialStartingThreatLevel: number = 0;
  private initialSkipDeployment: boolean = true;
  private initialAllowTacticalPause: boolean = true;
  private initialBonusLootCount: number = 0;
  private initialAgentControlEnabled: boolean = true;
  private initialUnitStyle: UnitStyle = UnitStyle.TacticalIcons;
  private initialThemeId: string = "default";
  private commandStream: RecordedCommand[] = [];
  private snapshots: GameState[] = [];
  private lastTickPersistTime: number = 0;
  private startFailureListener: ((message: string) => void) | null = null;
  private hasReportedState: boolean = false;
  private workerFailed: boolean = false;

  // Speed State
  private currentScale: number = 1.0;
  private lastNonPausedScale: number = 1.0;
  private isPaused: boolean = false;
  /** A pause or resume the worker has not reported back yet. */
  private awaitedPause: boolean | null = null;
  private allowTacticalPause: boolean = true;

  constructor(
    mapGeneratorFactory: MapGeneratorFactory,
    storage?: StorageProvider,
  ) {
    this.mapGeneratorFactory = mapGeneratorFactory;
    // Mission persistence goes through the StorageProvider abstraction so the
    // persistence layer can see/clear these keys (voidlock-8ge53). Fall back
    // to in-memory storage where localStorage is unavailable (node tests).
    this.storage =
      storage ??
      (typeof localStorage !== "undefined"
        ? new LocalStorageProvider()
        : new MockStorageProvider());
    this.worker = this.createWorker();
  }

  private createWorker(): Worker {
    // Vite handles this import with ?worker suffix
    const worker = new Worker(new URL("../engine/worker.ts", import.meta.url), {
      type: "module",
    });

    worker.onerror = (e) => {
      console.error("Worker error:", e.message, e.filename, e.lineno);
      // A worker that fails before its first state may never have loaded.
      if (!this.hasReportedState) this.workerFailed = true;
      const listener = this.startFailureListener;
      if (this.isStopped || this.hasReportedState || !listener) return;
      // No mission is running, so there is nothing to resume either.
      this.startFailureListener = null;
      this.stop();
      listener(e.message);
    };

    worker.onmessage = (e: MessageEvent<MainMessage>) => {
      if (this.isStopped) return;
      const msg = e.data;
      if (msg.type === "STATE_UPDATE") {
        // Session validation (Spec 8.12) - Only validate if sessionId is provided in the update
        const payloadSessionId = msg.payload.settings?.sessionId;
        if (this.currentSessionId && payloadSessionId && payloadSessionId !== this.currentSessionId) {
          console.warn(`[GameClient] Ignoring stale STATE_UPDATE for session ${payloadSessionId} (current: ${this.currentSessionId})`);
          return;
        }

        this.hasReportedState = true;

        // Authoritative speed/pause state sync from engine settings
        if (msg.payload.settings) {
          // An update sent before the worker saw a pause or resume must not
          // undo it: a message closing would look like the player's pause.
          if (this.awaitedPause === msg.payload.settings.isPaused) {
            this.awaitedPause = null;
          } else if (this.awaitedPause !== null) {
            msg.payload.settings.isPaused = this.awaitedPause;
          }
          this.currentScale = msg.payload.settings.timeScale;
          this.lastNonPausedScale = msg.payload.settings.targetTimeScale;
          this.isPaused = msg.payload.settings.isPaused;
          this.allowTacticalPause = msg.payload.settings.allowTacticalPause;
        }

        // Authoritative command sync from engine
        if (msg.payload.commandLog) {
          this.commandStream = msg.payload.commandLog.map((cl) => ({
            t: cl.tick,
            cmd: cl.command,
          }));
        }

        if (msg.payload.snapshots && msg.payload.settings.mode !== EngineMode.Replay) {
          this.snapshots = msg.payload.snapshots;
        }

        if (msg.payload.settings.mode === EngineMode.Simulation) {
          const now = Date.now();
          if (now - this.lastTickPersistTime >= 1000) {
            this.lastTickPersistTime = now;
            this.storage.save(MISSION_TICK_KEY, Math.floor(msg.payload.t));
          }

          if (msg.payload.commandLog) {
            this.storage.save(MISSION_LOG_KEY, msg.payload.commandLog);
          }
        }

        if (this.mainListener) {
          this.mainListener(msg.payload);
        }
        this.extraListeners.forEach((cb) => cb(msg.payload));
      }
    };
    return worker;
  }

  public init(cfg: GameClientInitConfig) {
    const p = GameClient.resolveInitConfig(cfg);

    this.isStopped = false;
    this.hasReportedState = false;
    this.startFailureListener = cfg.onStartFailure ?? null;
    // It would never answer (voidlock-wvm8f). A new one may load this time,
    // and reports to this mission if it does not.
    if (this.workerFailed) {
      this.workerFailed = false;
      this.worker.terminate();
      this.worker = this.createWorker();
    }
    this.currentSessionId = Math.random().toString(36).substring(2, 15);
    this.storeInitialParams(p);
    // Replays keep the snapshots they seek from; a new mission has none yet
    if (p.mode === EngineMode.Simulation) this.snapshots = [];

    const effectiveAllowTacticalPause = p.mode === EngineMode.Replay ? false : p.allowTacticalPause;
    const map = this.generateOrLoadMap({ seed: p.seed, prngVersion: p.prngVersion, width: p.width, height: p.height, mapGeneratorType: p.mapGeneratorType, spawnPointCount: p.spawnPointCount, bonusLootCount: p.bonusLootCount, mapData: p.mapData });

    this.initialMap = map;
    this.initCommandStream(p.commandLog);
    this.initSpeedState(p.startPaused, effectiveAllowTacticalPause, p.initialTimeScale);

    const initConfig: CoreEngineConfig = {
      ...p,
      map,
      initialTimeScale: p.initialTimeScale,
      allowTacticalPause: effectiveAllowTacticalPause,
      sessionId: this.currentSessionId ?? undefined,
      targetTimeScale: this.currentScale,
      initialCommandLog: p.commandLog,
    };
    this.postInitMessage(initConfig);

    if (p.mode === EngineMode.Simulation) {
      this.persistSimulationConfig({
        seed: p.seed, prngVersion: p.prngVersion, mapGeneratorType: p.mapGeneratorType, mapData: p.mapData,
        fogOfWarEnabled: p.fogOfWarEnabled, debugOverlayEnabled: p.debugOverlayEnabled,
        agentControlEnabled: p.agentControlEnabled, squadConfig: p.squadConfig,
        missionType: p.missionType, width: p.width, height: p.height,
        spawnPointCount: p.spawnPointCount, losOverlayEnabled: p.losOverlayEnabled,
        startingThreatLevel: p.startingThreatLevel, baseEnemyCount: p.baseEnemyCount,
        enemyGrowthPerMission: p.enemyGrowthPerMission, missionDepth: p.missionDepth,
        enemyRosterRank: p.enemyRosterRank,
        initialTimeScale: p.initialTimeScale, startPaused: p.startPaused,
        allowTacticalPause: p.allowTacticalPause, campaignNodeId: p.campaignNodeId,
        nodeType: p.nodeType, tuning: p.tuning, bonusLootCount: p.bonusLootCount, skipDeployment: p.skipDeployment,
      }, p.commandLog, p.targetTick);
    }
  }

  private static resolveInitConfig(cfg: GameClientInitConfig) {
    const defaultSquadConfig: SquadConfig = { soldiers: [], inventory: {} };
    const defaultCommandLog: CommandLogEntry[] = [];
    const defaultInitialSnapshots: GameState[] = [];

    return {
      seed: cfg.seed,
      prngVersion: cfg.prngVersion ?? PRNG_VERSION,
      mapGeneratorType: cfg.mapGeneratorType,
      mapData: cfg.mapData,
      fogOfWarEnabled: cfg.fogOfWarEnabled ?? true,
      debugOverlayEnabled: cfg.debugOverlayEnabled ?? false,
      agentControlEnabled: cfg.agentControlEnabled ?? true,
      unitStyle: cfg.unitStyle ?? UnitStyle.TacticalIcons,
      themeId: cfg.themeId ?? "default",
      squadConfig: cfg.squadConfig ?? defaultSquadConfig,
      missionType: cfg.missionType ?? MissionType.Default,
      width: cfg.width ?? 16,
      height: cfg.height ?? 16,
      spawnPointCount: cfg.spawnPointCount ?? 3,
      losOverlayEnabled: cfg.losOverlayEnabled ?? false,
      startingThreatLevel: cfg.startingThreatLevel ?? 0,
      initialTimeScale: cfg.initialTimeScale ?? 1.0,
      startPaused: cfg.startPaused ?? false,
      allowTacticalPause: cfg.allowTacticalPause ?? true,
      mode: cfg.mode ?? EngineMode.Simulation,
      commandLog: cfg.commandLog ?? defaultCommandLog,
      campaignNodeId: cfg.campaignNodeId,
      targetTick: cfg.targetTick ?? 0,
      baseEnemyCount: cfg.baseEnemyCount ?? 3,
      enemyGrowthPerMission: cfg.enemyGrowthPerMission ?? 1,
      missionDepth: cfg.missionDepth ?? 0,
      enemyRosterRank: cfg.enemyRosterRank,
      nodeType: cfg.nodeType,
      startingPoints: cfg.startingPoints,
      tuning: cfg.tuning,
      bonusLootCount: cfg.bonusLootCount ?? 0,
      skipDeployment: cfg.skipDeployment ?? true,
      debugSnapshots: cfg.debugSnapshots ?? false,
      debugSnapshotInterval: cfg.debugSnapshotInterval ?? 0,
      initialSnapshots: cfg.initialSnapshots ?? defaultInitialSnapshots,
    };
  }

  private storeInitialParams(p: {
    seed: number;
    prngVersion: number;
    squadConfig: SquadConfig;
    missionType: MissionType;
    nodeType?: CampaignNodeType;
    campaignNodeId?: string;
    missionDepth: number;
    enemyRosterRank?: number;
    baseEnemyCount: number;
    enemyGrowthPerMission: number;
    startingPoints?: number;
    tuning?: MissionTuning;
    startingThreatLevel: number;
    skipDeployment: boolean;
    allowTacticalPause: boolean;
    bonusLootCount: number;
    agentControlEnabled: boolean;
    unitStyle: UnitStyle;
    themeId: string;
  }): void {
    this.initialSeed = p.seed;
    this.initialPrngVersion = p.prngVersion;
    this.initialSquadConfig = p.squadConfig;
    this.initialMissionType = p.missionType;
    this.initialNodeType = p.nodeType;
    this.initialCampaignNodeId = p.campaignNodeId;
    this.initialMissionDepth = p.missionDepth;
    this.initialEnemyRosterRank = p.enemyRosterRank;
    this.initialBaseEnemyCount = p.baseEnemyCount;
    this.initialEnemyGrowthPerMission = p.enemyGrowthPerMission;
    this.initialStartingPoints = p.startingPoints;
    this.initialTuning = p.tuning;
    this.initialStartingThreatLevel = p.startingThreatLevel;
    this.initialSkipDeployment = p.skipDeployment;
    this.initialAllowTacticalPause = p.allowTacticalPause;
    this.initialBonusLootCount = p.bonusLootCount;
    this.initialAgentControlEnabled = p.agentControlEnabled;
    this.initialUnitStyle = p.unitStyle;
    this.initialThemeId = p.themeId;
  }

  private generateOrLoadMap(p: {
    seed: number;
    prngVersion: number;
    width: number;
    height: number;
    mapGeneratorType: MapGeneratorType;
    spawnPointCount: number;
    bonusLootCount: number;
    mapData?: MapDefinition;
  }): MapDefinition {
    const config: MapGenerationConfig = {
      seed: p.seed,
      prngVersion: p.prngVersion,
      width: p.width,
      height: p.height,
      type: p.mapGeneratorType,
      spawnPointCount: p.spawnPointCount,
      bonusLootCount: p.bonusLootCount,
    };
    const generator = this.mapGeneratorFactory(config);
    Logger.info(`GameClient: init mapGeneratorType=${p.mapGeneratorType}, hasMapData=${!!p.mapData}`);
    if (p.mapGeneratorType === MapGeneratorType.Static) {
      if (!p.mapData) throw new Error("mapData is required for Static map generator");
      return generator.load(p.mapData);
    }
    return generator.generate();
  }

  private initCommandStream(commandLog: CommandLogEntry[]): void {
    this.commandStream = commandLog.length > 0
      ? commandLog.map((cl) => ({ t: cl.tick, cmd: cl.command }))
      : [];
  }

  private initSpeedState(startPaused: boolean, allowTacticalPause: boolean, initialTimeScale: number): void {
    this.isPaused = startPaused;
    this.awaitedPause = null;
    this.allowTacticalPause = allowTacticalPause;
    const minScale = allowTacticalPause ? 0.1 : 1.0;
    const clampedScale = Math.min(Math.max(initialTimeScale, minScale), 10.0);
    this.currentScale = clampedScale;
    this.lastNonPausedScale = clampedScale;
  }



  private postInitMessage(payload: Extract<WorkerMessage, { type: "INIT" }>["payload"]): void {
    const msg: WorkerMessage = { type: "INIT", payload };
    this.worker.postMessage(msg);
  }

  private persistSimulationConfig(
    config: MissionConfig,
    commandLog: CommandLogEntry[],
    targetTick: number,
  ): void {
    this.storage.save(MISSION_CONFIG_KEY, config);
    this.storage.save(MISSION_LOG_KEY, commandLog);
    if (targetTick > 0) {
      this.storage.save(MISSION_TICK_KEY, targetTick);
    } else {
      // The last mission's tick would fast-forward this one
      this.storage.remove(MISSION_TICK_KEY);
    }
  }

  /**
   * Loads the persisted in-progress mission, if any.
   * Encapsulates the mission persistence keys so callers never touch storage.
   */
  public loadPersistedMissionState(): {
    config: MissionConfig;
    commandLog: CommandLogEntry[];
    targetTick: number;
  } | null {
    const config = this.storage.load<unknown>(MISSION_CONFIG_KEY);
    if (!config) return null;
    // Saved (empty) with the config, so a missing log is a damaged save
    const commandLog = this.storage.load<unknown>(MISSION_LOG_KEY);
    const targetTick = this.storage.load<unknown>(MISSION_TICK_KEY) ?? 0;
    if (
      !isMissionConfig(config) ||
      !isCommandLog(commandLog) ||
      !Number.isFinite(targetTick)
    ) {
      Logger.warn("GameClient: the saved mission is damaged and not resumed");
      return null;
    }
    // A save without a version was played on the first seed stream
    return {
      config: { ...config, prngVersion: config.prngVersion ?? 1 },
      commandLog,
      targetTick: targetTick as number,
    };
  }

  public clearMissionData() {
    this.storage.remove(MISSION_CONFIG_KEY);
    this.storage.remove(MISSION_LOG_KEY);
    this.storage.remove(MISSION_TICK_KEY);
  }

  public applyCommand(cmd: Command) {
    // Record command using engine ticks for determinism
    // Note: We no longer push to commandStream here manually.
    // It will be synced from the authoritative engine state in the next update.

    const msg: WorkerMessage = {
      type: "COMMAND",
      payload: cmd,
    };
    this.worker.postMessage(msg);
  }

  public toggleDebugOverlay(enabled: boolean) {
    this.applyCommand({
      type: CommandType.TOGGLE_DEBUG_OVERLAY,
      enabled,
    });
  }

  public toggleLosOverlay(enabled: boolean) {
    this.applyCommand({
      type: CommandType.TOGGLE_LOS_OVERLAY,
      enabled,
    });
  }

  public forceWin() {
    this.applyCommand({
      type: CommandType.DEBUG_FORCE_WIN,
    });
  }

  public forceLose() {
    this.applyCommand({
      type: CommandType.DEBUG_FORCE_LOSE,
    });
  }

  public queryState() {
    const msg: WorkerMessage = {
      type: "QUERY_STATE",
    };
    this.worker.postMessage(msg);
  }

  public setTimeScale(scale: number) {
    const minScale = this.allowTacticalPause ? 0.1 : 1.0;
    const effectiveScale = Math.min(Math.max(scale, minScale), 10.0);
    this.currentScale = effectiveScale;
    this.lastNonPausedScale = effectiveScale;
    this.sendTargetTimeScaleToWorker(effectiveScale);
  }

  public pause() {
    if (!this.isPaused) {
      this.isPaused = true;
      this.lastNonPausedScale = this.currentScale;
      this.sendPausedToWorker(true);
    }
  }

  public resume() {
    if (this.isPaused) {
      this.isPaused = false;
      this.currentScale = this.lastNonPausedScale;
      this.sendPausedToWorker(false);
    }
  }

  public togglePause() {
    if (this.isPaused) {
      this.resume();
    } else if (this.allowTacticalPause) {
      this.pause();
    }
  }

  public freezeForDialog() {
    if (!this.isPaused) {
      this.lastNonPausedScale = this.currentScale;
    }
    this.isPaused = true;
    this.sendPausedToWorker(true);
  }

  public unfreezeAfterDialog() {
    if (this.isPaused) {
      this.isPaused = false;
      this.currentScale = this.lastNonPausedScale;
      this.sendPausedToWorker(false);
    }
  }

  /**
   * Stops the mission outright while something irreversible is being confirmed:
   * the pause of freezeForDialog() still creeps at 0.1x (voidlock-9sesy).
   * The returned function puts the speed and the pause back.
   */
  public holdForDialog(): () => void {
    const paused = this.isPaused;
    const target = paused ? this.lastNonPausedScale : this.currentScale;
    this.sendTargetTimeScaleToWorker(0);
    this.isPaused = false;
    this.currentScale = 0;
    this.sendPausedToWorker(false);
    return () => {
      this.sendTargetTimeScaleToWorker(target);
      this.lastNonPausedScale = target;
      this.isPaused = paused;
      this.currentScale = paused ? (this.allowTacticalPause ? 0.1 : 0) : target;
      this.sendPausedToWorker(paused);
    };
  }

  public getTimeScale(): number {
    if (this.isPaused) {
      return this.allowTacticalPause ? 0.1 : 0.0;
    }
    return this.currentScale;
  }

  public getTargetScale(): number {
    return this.lastNonPausedScale;
  }

  public getIsPaused(): boolean {
    return this.isPaused;
  }

  private sendTargetTimeScaleToWorker(scale: number) {
    const msg: WorkerMessage = {
      type: "SET_TARGET_TIME_SCALE",
      payload: scale,
    };
    this.worker.postMessage(msg);
  }

  private sendPausedToWorker(paused: boolean) {
    this.awaitedPause = paused;
    const msg: WorkerMessage = {
      type: "SET_PAUSED",
      payload: paused,
    };
    this.worker.postMessage(msg);
  }

  public getReplayData(): ReplayData | null {
    if (!this.initialMap || !this.initialSquadConfig) return null;
    return {
      seed: this.initialSeed,
      prngVersion: this.initialPrngVersion,
      missionType: this.initialMissionType,
      map: this.initialMap,
      squadConfig: this.initialSquadConfig,
      commands: [...this.commandStream],
      snapshots: [...this.snapshots],
      nodeType: this.initialNodeType,
      campaignNodeId: this.initialCampaignNodeId,
      missionDepth: this.initialMissionDepth,
      enemyRosterRank: this.initialEnemyRosterRank,
      baseEnemyCount: this.initialBaseEnemyCount,
      enemyGrowthPerMission: this.initialEnemyGrowthPerMission,
      startingPoints: this.initialStartingPoints,
      tuning: this.initialTuning,
      startingThreatLevel: this.initialStartingThreatLevel,
      skipDeployment: this.initialSkipDeployment,
      allowTacticalPause: this.initialAllowTacticalPause,
      bonusLootCount: this.initialBonusLootCount,
      agentControlEnabled: this.initialAgentControlEnabled,
      unitStyle: this.initialUnitStyle,
      themeId: this.initialThemeId,
    };
  }

  private buildReplayInitConfig(
    data: ReplayData,
    targetTick: number,
    startPaused: boolean,
    initialTimeScale: number,
  ): GameClientInitConfig {
    const commandLog: CommandLogEntry[] = data.commands.map((rc) => ({
      tick: rc.t,
      command: rc.cmd,
    }));

    return {
      seed: data.seed,
      prngVersion: data.prngVersion ?? 1,
      mapGeneratorType: MapGeneratorType.Static,
      mapData: data.map,
      fogOfWarEnabled: true,
      debugOverlayEnabled: false,
      agentControlEnabled: data.agentControlEnabled ?? true,
      unitStyle: data.unitStyle ?? UnitStyle.TacticalIcons,
      themeId: data.themeId ?? "default",
      squadConfig: data.squadConfig,
      missionType: data.missionType || MissionType.Default,
      width: data.map.width,
      height: data.map.height,
      spawnPointCount: 0,
      losOverlayEnabled: false,
      startingThreatLevel: data.startingThreatLevel ?? 0,
      initialTimeScale,
      startPaused,
      allowTacticalPause: data.allowTacticalPause ?? true,
      mode: EngineMode.Replay,
      commandLog,
      campaignNodeId: data.campaignNodeId,
      targetTick,
      baseEnemyCount: data.baseEnemyCount ?? 3,
      enemyGrowthPerMission: data.enemyGrowthPerMission ?? 1,
      missionDepth: data.missionDepth ?? 0,
      enemyRosterRank: data.enemyRosterRank,
      nodeType: data.nodeType,
      startingPoints: data.startingPoints,
      tuning: data.tuning,
      bonusLootCount: data.bonusLootCount ?? 0,
      skipDeployment: data.skipDeployment ?? true,
      debugSnapshots: true,
      debugSnapshotInterval: 100,
      initialSnapshots: this.snapshots,
    };
  }

  public loadReplay(data: ReplayData) {
    this.snapshots = data.snapshots ?? [];
    const cfg = this.buildReplayInitConfig(data, 0, false, 1.0);
    this.init(cfg);
  }

  public seek(tick: number) {
    const data = this.getReplayData();
    if (!data) return;
    const cfg = this.buildReplayInitConfig(data, tick, this.isPaused, this.currentScale);
    this.init(cfg);
  }

  public onStateUpdate(cb: ((state: GameState) => void) | null) {
    this.mainListener = cb;
  }

  public addStateUpdateListener(cb: (state: GameState) => void) {
    this.extraListeners.push(cb);
  }

  public removeStateUpdateListener(cb: (state: GameState) => void) {
    this.extraListeners = this.extraListeners.filter((l) => l !== cb);
  }

  public stop() {
    this.isStopped = true;
    // We no longer clear state update listeners here to allow DebriefScreen
    // to continue receiving updates for replay if stop() was called during mission end.
    this.clearMissionData();
    const msg: WorkerMessage = {
      type: "STOP",
    };
    this.worker.postMessage(msg);
  }

  public clearStateUpdateListeners() {
    this.mainListener = null;
    this.extraListeners = [];
  }

  public terminate() {
    this.isStopped = true;
    this.clearMissionData();
    this.worker.terminate();
  }
}
