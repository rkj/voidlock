import type {
  MapDefinition,
  GameState,
  Unit,
  Enemy,
  Command,
  SquadConfig,
  Door,
  CommandLogEntry,
  UseItemCommand,
  CoreEngineConfig,
  CampaignNodeType,
  LootItem,
  Objective,
} from "@src/shared/types";
import {
  MissionType,
  EngineMode,
  CommandType,
} from "@src/shared/types";
import { PRNG } from "@src/shared/PRNG";
import { Logger } from "@src/shared/Logger";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { GameGrid } from "./GameGrid";
import { Pathfinder } from "./Pathfinder";
import { LineOfSight } from "./LineOfSight";
import { Director } from "./Director";
import { carriesSentry } from "./sentries";
import { objectivesSecured } from "./ai/behaviors/BehaviorUtils";
import { openingPlacement, type OpeningPlacement } from "./OpeningPlacement";
import { DIRECTOR, INTRO_MISSION } from "./config/GameConstants";
import { isIntroNodeId } from "@src/shared/campaign_types";
import type { IDirector } from "./interfaces/IDirector";
import { ItemEffectService } from "./managers/ItemEffectService";
import { MissionManager } from "./managers/MissionManager";
import { DoorManager } from "./managers/DoorManager";
import { VisibilityManager } from "./managers/VisibilityManager";
import { EnemyManager } from "./managers/EnemyManager";
import { UnitManager } from "./managers/UnitManager";
import { TurretManager } from "./managers/TurretManager";
import { CommandHandler } from "./managers/CommandHandler";
import { LootManager } from "./managers/LootManager";
import { UnitSpawner } from "./managers/UnitSpawner";
import { markCellDiscovered, rehydrateGridState } from "@src/shared/VisibilityUtils";
import { MovementManager } from "./managers/MovementManager";

import type { MissionTuning } from "@src/shared/campaign_types";
export class CoreEngine {
  private prng: PRNG;
  private gameGrid: GameGrid;
  private pathfinder: Pathfinder;
  private los: LineOfSight;
  private state: GameState;
  private director: IDirector;

  private missionManager: MissionManager;
  private doorManager: DoorManager;
  private visibilityManager: VisibilityManager;
  private enemyManager: EnemyManager;
  private unitManager: UnitManager;
  private movementManager: MovementManager;
  private turretManager: TurretManager;
  private lootManager: LootManager;
  private commandHandler: CommandHandler;
  private unitSpawner: UnitSpawner;

  private commandLog: CommandLogEntry[] = [];
  private replayIndex: number = 0;
  private isCatchingUp: boolean = false;
  private sentMap: boolean = false;
  private snapshots: GameState[] = [];
  private lastSnapshotTick: number = -1;
  private lastReturnedCommandLogLength: number = -1;

  // For test compatibility
  public get doors(): Map<string, Door> {
    return this.doorManager.getDoors();
  }

  constructor(cfg: CoreEngineConfig) {
    const p = CoreEngine.applyDefaults(cfg);

    this.prng = new PRNG(p.seed, p.prngVersion);
    this.gameGrid = new GameGrid(p.map);
    this.doorManager = new DoorManager(p.map.doors ?? [], this.gameGrid);
    this.pathfinder = new Pathfinder(this.gameGrid.getGraph(), this.doorManager.getDoors());
    this.los = new LineOfSight(this.gameGrid.getGraph(), this.doorManager.getDoors());

    this.movementManager = new MovementManager(this.gameGrid, this.pathfinder);
    this.enemyManager = new EnemyManager(this.movementManager);
    this.unitManager = new UnitManager({ gameGrid: this.gameGrid, pathfinder: this.pathfinder, movementManager: this.movementManager, los: this.los, agentControlEnabled: p.agentControlEnabled, artifactSpeedBonus: p.missionType === MissionType.Prologue || isIntroNodeId(p.campaignNodeId) || !p.campaignNodeId ? -10 : undefined, origin: p.map.extraction ?? p.map.spawnPoints?.[0]?.pos, doors: new Map(p.map.doors?.map((d) => [d.id, d])) });
    this.turretManager = new TurretManager(this.los);
    this.lootManager = new LootManager();
    this.missionManager = new MissionManager(p.missionType, this.prng);
    this.visibilityManager = new VisibilityManager(this.los);
    this.unitSpawner = new UnitSpawner(this.prng);

    this.commandLog = p.initialCommandLog;
    this.replayIndex = 0;

    this.state = this.buildInitialState(p);
    this.updateEffectiveTimeScale();

    const protectOpening = DIRECTOR.OPENING_CONTACT_MIN_STEPS > 0 &&
      p.missionType !== MissionType.Prologue && !isIntroNodeId(p.campaignNodeId);
    const placement = protectOpening
      ? openingPlacement(p.map, this.pathfinder, this.los, DIRECTOR.OPENING_CONTACT_MIN_STEPS)
      : undefined;
    const itemEffectService = new ItemEffectService();
    this.director = this.setupDirector({ ...p, itemEffectService, placement });
    this.commandHandler = new CommandHandler(this.unitManager, this.director);

    this.missionManager.setupMission({ state: this.state, map: p.map, enemyManager: this.enemyManager, squadConfig: p.squadConfig, nodeType: p.nodeType, lootManager: this.lootManager, graph: this.gameGrid.getGraph(), tuning: p.tuning, placement });
    this.setupSpawnsAndVisibility({ map: p.map, squadConfig: p.squadConfig, missionType: p.missionType, skipDeployment: p.skipDeployment });

    if (p.skipDeployment && p.mode !== EngineMode.Replay && this.commandLog.length === 0) {
      this.autoAssignExploration();
    }

    this.runCatchup({ mode: p.mode, targetTick: p.targetTick, initialSnapshots: p.initialSnapshots });
  }

  private static applyDefaults(cfg: CoreEngineConfig) {
    return {
      map: cfg.map,
      seed: cfg.seed,
      prngVersion: cfg.prngVersion,
      squadConfig: cfg.squadConfig,
      agentControlEnabled: cfg.agentControlEnabled ?? true,
      debugOverlayEnabled: cfg.debugOverlayEnabled ?? false,
      missionType: cfg.missionType ?? MissionType.Default,
      losOverlayEnabled: cfg.losOverlayEnabled ?? false,
      startingThreatLevel: cfg.startingThreatLevel ?? 0,
      initialTimeScale: cfg.initialTimeScale ?? 1.0,
      startPaused: cfg.startPaused ?? false,
      mode: cfg.mode ?? EngineMode.Simulation,
      initialCommandLog: cfg.initialCommandLog ?? [],
      allowTacticalPause: cfg.allowTacticalPause ?? true,
      targetTick: cfg.targetTick ?? 0,
      baseEnemyCount: cfg.baseEnemyCount ?? 3,
      enemyGrowthPerMission: cfg.enemyGrowthPerMission ?? 1,
      missionDepth: cfg.missionDepth ?? 0,
      enemyRosterRank: cfg.enemyRosterRank,
      nodeType: cfg.nodeType,
      campaignNodeId: cfg.campaignNodeId,
      startingPoints: cfg.startingPoints,
      tuning: cfg.tuning,
      skipDeployment: cfg.skipDeployment ?? true,
      debugSnapshots: cfg.debugSnapshots ?? false,
      debugSnapshotInterval: cfg.debugSnapshotInterval ?? 0,
      initialSnapshots: cfg.initialSnapshots ?? [],
      targetTimeScale: cfg.targetTimeScale ?? 1.0,
      sessionId: cfg.sessionId,
    };
  }

  private buildInitialState(p: {
    map: MapDefinition;
    seed: number;
    missionType: MissionType;
    nodeType?: CampaignNodeType;
    campaignNodeId?: string;
    startingThreatLevel: number;
    skipDeployment: boolean;
    mode: EngineMode;
    debugOverlayEnabled: boolean;
    debugSnapshots: boolean;
    debugSnapshotInterval: number;
    losOverlayEnabled: boolean;
    initialTimeScale: number;
    targetTimeScale: number;
    startPaused: boolean;
    allowTacticalPause: boolean;
    sessionId?: string;
    squadConfig: SquadConfig;
  }): GameState {
    return {
      t: 0,
      seed: p.seed,
      missionType: p.missionType,
      nodeType: p.nodeType,
      campaignNodeId: p.campaignNodeId,
      map: {
        ...p.map,
        boundaries:
          p.map.boundaries ??
          this.gameGrid
            .getGraph()
            .getAllBoundaries()
            .map((b) => ({
              x1: b.x1,
              y1: b.y1,
              x2: b.x2,
              y2: b.y2,
              type: b.type,
              doorId: b.doorId,
            })),
      },
      units: [],
      enemies: [],
      loot: [],
      mines: [],
      turrets: [],
      gridState: new Uint8Array(p.map.width * p.map.height),
      objectives: [],
      stats: {
        threatLevel: p.startingThreatLevel,
        aliensKilled: 0,
        elitesKilled: 0,
        scrapGained: 0,
        casualties: 0,
      },
      status: p.skipDeployment ? "Playing" : "Deployment",
      settings: {
        mode: p.mode,
        debugOverlayEnabled: p.debugOverlayEnabled,
        debugSnapshots: p.debugSnapshots,
        debugSnapshotInterval: p.debugSnapshotInterval,
        losOverlayEnabled: p.losOverlayEnabled,
        timeScale: p.initialTimeScale,
        targetTimeScale: p.targetTimeScale,
        isPaused: p.startPaused,
        isSlowMotion: p.initialTimeScale < 1.0,
        allowTacticalPause: p.allowTacticalPause,
        sessionId: p.sessionId,
      },
      // A copy: the engine spends from it and the caller may reuse its config
      squadInventory: { ...(p.squadConfig.inventory || {}) },
      entityIdCounter: 0,
    };
  }

  private setupDirector(p: {
    map: MapDefinition;
    missionType: MissionType;
    startingThreatLevel: number;
    baseEnemyCount: number;
    enemyGrowthPerMission: number;
    missionDepth: number;
    enemyRosterRank?: number;
    startingPoints?: number;
    campaignNodeId?: string;
    tuning?: MissionTuning;
    itemEffectService: ItemEffectService;
    placement?: OpeningPlacement;
  }): IDirector {
    const spawnPoints = p.map.spawnPoints ?? [];
    const introductory = isIntroNodeId(p.campaignNodeId);
    const effectiveStartingPoints =
      p.startingPoints ??
      (introductory
        ? INTRO_MISSION.STARTING_ENEMIES
        : this.defaultStartingPoints(p));

    const director = new Director({
      spawnPoints,
      prng: this.prng,
      onSpawn: (enemy) => this.enemyManager.addEnemy(this.state, enemy),
      itemEffectService: p.itemEffectService,
      startingThreatLevel: p.startingThreatLevel,
      map: p.map,
      startingPoints: p.tuning?.eventAmbush
        ? Math.max(0, effectiveStartingPoints - DIRECTOR.EVENT_AMBUSH_OPENING_REDUCTION)
        : effectiveStartingPoints,
      placement: p.placement,
      introductory,
      turnDurationMs: p.tuning?.turnDurationMs,
      missionType: p.missionType,
      rank: p.enemyRosterRank ?? p.missionDepth,
      nodeType: this.state.nodeType,
      squadHasSentry: carriesSentry(this.state.squadInventory),
      // A custom mission is one with no campaign behind it
      customWaves:
        p.campaignNodeId || p.missionDepth > 0
          ? undefined
          : { baseSize: p.baseEnemyCount, growth: p.enemyGrowthPerMission },
      countAlive: (type) =>
        this.state.enemies.filter((e) => e.type === type && e.hp > 0).length,
      objectivesSecured: () => objectivesSecured(this.state),
      bossHiveDestroyed: () =>
        this.state.objectives.some(
          (o) => o.targetEnemyId === "boss-hive" && o.state === "Completed",
        ),
    });
    director.preSpawn();
    return director;
  }

  /** The opening enemy budget when the mission does not state one. */
  private defaultStartingPoints(p: {
    map: MapDefinition;
    baseEnemyCount: number;
    enemyGrowthPerMission: number;
    missionDepth: number;
    campaignNodeId?: string;
  }): number {
    if (DIRECTOR.STARTING_POINTS_BY_MAP_WIDTH && p.campaignNodeId) {
      const steps = Math.min(6, Math.max(0, p.map.width - 6));
      return Math.floor(p.baseEnemyCount + p.enemyGrowthPerMission * steps);
    }
    return p.missionDepth > 0
      ? p.baseEnemyCount + p.missionDepth * p.enemyGrowthPerMission
      : 0;
  }

  private setupSpawnsAndVisibility(p: {
    map: MapDefinition;
    squadConfig: SquadConfig;
    missionType: MissionType;
    skipDeployment: boolean;
  }): void {
    // Mission-specific Spawns
    if (p.missionType === MissionType.EscortVIP) {
      const vips = this.unitSpawner.spawnVIPs(p.map);
      vips.forEach((vip) => this.addUnit(vip));
      this.visibilityManager.revealVIPs(this.state);
    }

    // Spawn units based on squadConfig
    const squadUnits = this.unitSpawner.spawnSquad(p.map, p.squadConfig, p.skipDeployment);
    squadUnits.forEach((unit) => this.addUnit(unit));

    // Reveal spawn area and update initial visibility
    this.visibilityManager.revealSpawnArea(this.state);
    this.visibilityManager.updateVisibility(this.state, this.doorManager);
  }

  private autoAssignExploration(): void {
    const explorationUnitIds = this.state.units
      .filter((u) => u.archetypeId !== "vip" && u.aiEnabled !== false)
      .map((u) => u.id);

    if (explorationUnitIds.length > 0) {
      this.applyCommand({
        type: CommandType.EXPLORE,
        unitIds: explorationUnitIds,
      });
    }
  }

  private runCatchup(p: {
    mode: EngineMode;
    targetTick: number;
    initialSnapshots: GameState[];
  }): void {
    let finalCatchupTick = p.targetTick;
    if (p.mode === EngineMode.Simulation) {
      const lastCommandTick =
        this.commandLog.length > 0
          ? this.commandLog[this.commandLog.length - 1].tick
          : 0;
      finalCatchupTick = Math.max(lastCommandTick, p.targetTick);
    }

    // Orders given before the first tick are stamped 0, so a log alone is a
    // reason to catch up (voidlock-3xa9z)
    const isSimulation = p.mode === EngineMode.Simulation;
    if (finalCatchupTick <= 0 && !(isSimulation && this.commandLog.length > 0)) {
      return;
    }

    if (p.initialSnapshots && p.initialSnapshots.length > 0) {
      const bestSnapshot = p.initialSnapshots
        .filter((s) => s.t <= finalCatchupTick)
        .reduce(
          (prev, curr) => (curr.t > prev.t ? curr : prev),
          p.initialSnapshots[0],
        );

      if (bestSnapshot && bestSnapshot.t > 0 && bestSnapshot.t <= finalCatchupTick) {
        this.hydrateFromSnapshot(bestSnapshot);
      }
    }

    this.isCatchingUp = true;
    // A failed step does not advance the clock (voidlock-gp668)
    while (
      this.state.status !== "Error" &&
      this.state.t + 16 <= finalCatchupTick
    ) {
      this.state.attackEvents = [];
      this.simulationStep(16);
    }
    // Orders given at the last recorded tick have no later step to apply them
    if (isSimulation && this.state.status !== "Error") {
      try {
        this.applyRecordedCommands();
      } catch (error) {
        this.fail(error);
      }
    }
    this.isCatchingUp = false;
  }

  private applyRecordedCommands() {
    while (
      this.replayIndex < this.commandLog.length &&
      this.commandLog[this.replayIndex].tick <= this.state.t
    ) {
      this.commandHandler.applyCommand(
        this.state,
        this.commandLog[this.replayIndex].command,
      );
      this.replayIndex++;
    }
  }

  private fail(error: unknown) {
    Logger.error("CRITICAL: Error during simulationStep", error);
    this.state = {
      ...this.state,
      status: "Error",
    };
  }

  private hydrateFromSnapshot(snapshot: GameState) {
    const originalMap = this.state.map;
    this.state = {
      ...snapshot,
      // The session, mode and speed belong to this engine, not to the one that
      // took the snapshot (voidlock-2ilkl)
      settings: {
        ...this.state.settings,
        debugOverlayEnabled: snapshot.settings.debugOverlayEnabled,
        losOverlayEnabled: snapshot.settings.losOverlayEnabled,
      },
      units: snapshot.units.map((u) => ({ ...u })),
      enemies: snapshot.enemies.map((e) => ({ ...e })),
      loot: snapshot.loot.map((l) => ({ ...l })),
      mines: snapshot.mines.map((m) => ({ ...m })),
      turrets: snapshot.turrets.map((t) => ({ ...t })),
      objectives: snapshot.objectives.map((o) => ({ ...o })),
      gridState: rehydrateGridState(
        snapshot,
        snapshot.map.width,
        snapshot.map.height,
      ),
      map: {
        ...snapshot.map,
        // Restore authoritative static data if snapshot omitted it (ADR 0032)
        cells:
          snapshot.map.cells && snapshot.map.cells.length > 0
            ? snapshot.map.cells
            : originalMap.cells,
        walls:
          snapshot.map.walls && snapshot.map.walls.length > 0
            ? snapshot.map.walls
            : originalMap.walls,
        boundaries:
          snapshot.map.boundaries && snapshot.map.boundaries.length > 0
            ? snapshot.map.boundaries
            : originalMap.boundaries,
      },
    };

    if (snapshot.rngState !== undefined) {
      this.prng.setSeed(snapshot.rngState);
    }
    if (snapshot.directorState) {
      this.director.setState(snapshot.directorState);
    }

    // Re-initialize dynamic managers with snapshot state
    if (snapshot.map.doors) {
      this.doorManager.setDoors(snapshot.map.doors);
    }

    // Advance replayIndex to the correct position for the snapshot time. Orders
    // stamped with that time were given after the snapshot was taken.
    this.replayIndex = 0;
    while (
      this.replayIndex < this.commandLog.length &&
      this.commandLog[this.replayIndex].tick < this.state.t
    ) {
      this.replayIndex++;
    }
  }

  public clearUnits() {
    this.state.units = [];
  }

  public clearEnemies() {
    this.state.enemies = [];
  }

  public addUnit(unit: Unit) {
    this.state.units.push(unit);
  }

  public addEnemy(enemy: Enemy) {
    this.enemyManager.addEnemy(this.state, enemy);
  }

  public handleUseItem(state: GameState, cmd: UseItemCommand): void {
    this.director.handleUseItem(state, cmd);
  }

  public getThreatLevel(): number {
    return this.director.getThreatLevel();
  }

  public preSpawn(): void {
    this.director.preSpawn();
  }

  public getState(
    pruneForObservation: boolean = false,
    includeSnapshots: boolean = false,
  ): GameState {
    const state = this.state;
    const shouldPrune = pruneForObservation && !state.settings.debugOverlayEnabled;

    const copy: GameState = {
      ...state,
      units: [...state.units],
      enemies: this.pruneByVisibility(state.enemies, state, shouldPrune, 1),
      loot: this.pruneByVisibility(state.loot, state, shouldPrune, 3),
      mines: this.pruneByVisibility(state.mines, state, shouldPrune, 1),
      turrets: this.pruneByVisibility(state.turrets, state, shouldPrune, 1),
      attackEvents: state.attackEvents ? [...state.attackEvents] : [],
      objectives: [...state.objectives],
      gridState: new Uint8Array(state.gridState),

      rngState: this.prng.getSeed(),
      directorState: this.director.getState(),
      stats: { ...state.stats },
      settings: { ...state.settings },
      squadInventory: { ...state.squadInventory },
      map: this.buildMapPayload(state, shouldPrune),
    };

    if (!this.sentMap && pruneForObservation) {
      this.sentMap = true;
    }

    if (pruneForObservation) {
      if (this.commandLog.length !== this.lastReturnedCommandLogLength) {
        copy.commandLog = [...this.commandLog];
        this.lastReturnedCommandLogLength = this.commandLog.length;
      }
    } else {
      copy.commandLog = [...this.commandLog];
    }

    if (includeSnapshots && this.state.settings.debugSnapshots) {
      copy.snapshots = [...this.snapshots];
    }

    return copy;
  }

  public getEffectiveTimeScale(): number {
    return this.state.settings.timeScale;
  }

  public getDebugSnapshots(): boolean {
    return this.state.settings.debugSnapshots;
  }

  private pruneByVisibility<T extends { pos: { x: number; y: number } }>(
    items: T[],
    state: GameState,
    shouldPrune: boolean,
    bitMask: number,
  ): T[] {
    if (!shouldPrune) return [...items];
    return items.filter((item) => {
      const cell = MathUtils.toCellCoord(item.pos);
      const idx = cell.y * state.map.width + cell.x;
      return state.gridState && (state.gridState[idx] & bitMask) !== 0;
    });
  }

  private buildMapPayload(
    state: GameState,
    shouldPrune: boolean,
  ): GameState["map"] {
    return {
      ...state.map,
      // Omit large static data after first send
      cells: this.sentMap ? [] : state.map.cells,
      walls: this.sentMap ? [] : state.map.walls,
      boundaries: this.sentMap ? [] : state.map.boundaries,
      // Always include critical mission entities (ADR 0032)
      spawnPoints: state.map.spawnPoints ?? [],
      extraction: state.map.extraction,
      squadSpawns:
        state.map.squadSpawns ??
        (state.map.squadSpawn ? [state.map.squadSpawn] : []),
      objectives: state.map.objectives ?? [],
      // Doors are dynamic, always send them
      doors: this.doorPayload(state, shouldPrune),
    };
  }

  /**
   * A windup shows on its door, so that the alien behind it can stay unseen. It
   * is read from the aliens each time, so that it cannot outlast the windup.
   */
  private doorPayload(state: GameState, shouldPrune: boolean): Door[] {
    return Array.from(this.doorManager.getDoors().values()).map((d) => {
      const door = { ...d };
      // A door restored from a snapshot still carries the old one
      delete door.breach;
      const breach = state.enemies.find(
        (e) => e.hp > 0 && e.breach?.doorId === d.id,
      )?.breach;
      const sides = d.segment.map((cell) => ({
        pos: MathUtils.getCellCenter(cell),
      }));
      if (
        breach &&
        this.pruneByVisibility(sides, state, shouldPrune, 1).length > 0
      ) {
        door.breach = {
          startedAt: breach.startedAt,
          completesAt: breach.completesAt,
        };
      }
      return door;
    });
  }

  public applyCommand(cmd: Command) {
    if (this.state.settings.mode === EngineMode.Simulation) {
      const tick = this.state.t;
      this.commandHandler.applyCommand(this.state, cmd);
      // Recorded only once handled: a command that throws must not come back
      // when the mission is resumed (voidlock-wvm8f)
      if (!this.isCatchingUp) {
        this.commandLog.push({ tick, command: cmd });
      }

      if (cmd.type === CommandType.START_MISSION) {
        this.autoAssignExploration();
      }
    }
  }

  public setTimeScale(scale: number) {
    this.setTargetTimeScale(scale);
  }
  
  public setTargetTimeScale(scale: number) {
    let effectiveScale = scale;
    if (!this.state.settings.allowTacticalPause && scale < 1.0 && scale > 0) {
      effectiveScale = 1.0;
    }
    this.state.settings.targetTimeScale = effectiveScale;
    this.updateEffectiveTimeScale();
  }

  public setPaused(paused: boolean) {
    this.state.settings.isPaused = paused;
    this.updateEffectiveTimeScale();
  }

  private updateEffectiveTimeScale() {
    const settings = this.state.settings;
    if (settings.isPaused) {
      // If paused, use 0.1 for Active Pause (if allowed) or 0.0 for absolute pause
      settings.timeScale = settings.allowTacticalPause ? 0.1 : 0.0;
    } else {
      // If not paused, use the target time scale
      settings.timeScale = settings.targetTimeScale;
    }
    settings.isSlowMotion = settings.timeScale < 1.0;
  }

  private accumulator: number = 0;
  private readonly SIM_TICK_MS: number = 16;

  public update(scaledDt: number) {
    const isPlaying = this.state.status === "Playing";
    const isReplay = this.state.settings.mode === EngineMode.Replay;
    
    if (
      !isPlaying &&
      !this.isCatchingUp &&
      !isReplay
    )
      return;

    if (scaledDt === 0 && !this.isCatchingUp) return;

    // Reset attack events at the start of each high-level update call.
    // This allows events to accumulate if multiple simulation steps are run.
    this.state.attackEvents = [];

    // Use an accumulator to ensure fixed simulation steps for determinism.
    // This ensures that update(32) is identical to update(16) twice.
    this.accumulator += scaledDt;

    while (this.accumulator >= this.SIM_TICK_MS) {
      this.simulationStep(this.SIM_TICK_MS);
      this.accumulator -= this.SIM_TICK_MS;
    }
  }

  private simulationStep(dt: number) {
    try {
      // Command Playback in Replay Mode or Catch-up Phase
      if (this.state.settings.mode === EngineMode.Replay || this.isCatchingUp) {
        this.applyRecordedCommands();
      }

      // Use a fresh reference for the tick update
      this.state = {
        ...this.state,
        t: this.state.t + dt,
        stats: {
          ...this.state.stats,
          threatLevel: this.director.getThreatLevel(),
        },
      };

      // 1. Director & Spawn (Uses dt to follow game speed and pause)
      this.director.update(dt);
      // Re-sync threat level after director update
      this.state.stats.threatLevel = this.director.getThreatLevel();

      // 2. Doors
      this.doorManager.update(this.state, dt);

      // 3. Visibility
      this.visibilityManager.updateVisibility(this.state, this.doorManager);

      // 4. Mission (Objectives Visibility)
      this.missionManager.updateObjectives(this.state);
      this.missionManager.handlePrologueContact(this.state);

      // 5. Units (Now uses dt for all timers)
      this.unitManager.update({
        state: this.state,
        dt,
        doors: this.doorManager.getDoors(),
        prng: this.prng,
        lootManager: this.lootManager,
        director: this.director,
      });

      // 6. Enemies
      this.enemyManager.update({
        state: this.state,
        dt,
        gameGrid: this.gameGrid,
        pathfinder: this.pathfinder,
        los: this.los,
        prng: this.prng,
        combatManager: this.unitManager.getCombatManager(),
        doors: this.doorManager.getDoors(),
        destroyDoor: (doorId) => this.doorManager.destroy(doorId),
      });

      // 7. Turrets
      this.turretManager.update(
        this.state,
        dt,
        this.prng,
        this.unitManager.getCombatManager(),
      );

      // 7.5. Scripted Rescue (Prologue only)
      this.missionManager.handlePrologueRescue(this.state);

      // 8. Cleanup Death (Must be after both Unit and Enemy updates)
      this.unitManager.cleanupDeaths(this.state);

      // 8. Win/Loss. Objectives are settled again first, so that this tick's
      // kills, uploads and extractions count and are rewarded (voidlock-jb45s)
      this.missionManager.updateObjectives(this.state);
      this.missionManager.checkWinLoss(this.state);

      // 9. Debug Snapshots
      const interval = this.state.settings.debugSnapshotInterval || 0;
      const shouldSnapshot =
        (this.state.settings.debugSnapshots || interval > 0) &&
        !this.isCatchingUp;

      if (shouldSnapshot) {
        const snapshotIntervalMs = interval > 0 ? interval * 16 : 1600; // Default to 100 ticks if only boolean is set
        if (
          this.lastSnapshotTick === -1 ||
          this.state.t >= this.lastSnapshotTick + snapshotIntervalMs
        ) {
          this.snapshots.push(this.cloneStateForSnapshot(this.getState(false, false)));
          this.lastSnapshotTick = this.state.t;
        }
      }
    } catch (error) {
      this.fail(error);
    }
  }

  private cloneStateForSnapshot(state: GameState): GameState {
    return {
      ...state,
      units: state.units.map((u) => ({
        ...u,
        pos: { ...u.pos },
        path: u.path ? u.path.map((p) => ({ ...p })) : undefined,
        commandQueue: u.commandQueue.map((c) => ({ ...c })),
        channeling: u.channeling ? { ...u.channeling } : undefined,
      })),
      enemies: state.enemies.map((e) => ({
        ...e,
        pos: { ...e.pos },
      })),
      loot: state.loot.map((l) => ({
        ...l,
        pos: { ...l.pos },
      })),
      mines: state.mines.map((m) => ({
        ...m,
        pos: { ...m.pos },
      })),
      turrets: state.turrets.map((t) => ({
        ...t,
        pos: { ...t.pos },
      })),
      attackEvents: state.attackEvents ? state.attackEvents.map((ae) => ({ ...ae })) : [],
      objectives: state.objectives.map((o) => ({ ...o })),
      gridState: new Uint8Array(state.gridState),
      stats: { ...state.stats },
      settings: { ...state.settings },
      squadInventory: { ...state.squadInventory },
    };
  }

  // --- Test & Integration Seams ---

  public setUnits(units: Unit[]): void {
    this.state.units = units;
  }

  public setLoot(loot: LootItem[]): void {
    this.state.loot = loot;
  }

  public setEnemies(enemies: Enemy[]): void {
    this.state.enemies = enemies;
  }

  public revealCells(cellCoords: string[]): void {
    for (const coord of cellCoords) {
      const [xStr, yStr] = coord.split(',');
      const x = parseInt(xStr, 10);
      const y = parseInt(yStr, 10);
      if (!isNaN(x) && !isNaN(y)) {
        markCellDiscovered(this.state, x, y);
      }
    }
  }

  public updateUnit(unitId: string, updates: Partial<Unit>): void {
    const unit = this.state.units.find(u => u.id === unitId);
    if (unit) {
      Object.assign(unit, updates);
    }
  }

  public updateEnemy(enemyId: string, updates: Partial<Enemy>): void {
    const enemy = this.state.enemies.find(e => e.id === enemyId);
    if (enemy) {
      Object.assign(enemy, updates);
    }
  }

  public updateObjective(objectiveId: string, updates: Partial<Objective>): void {
    const obj = this.state.objectives.find(o => o.id === objectiveId);
    if (obj) {
      Object.assign(obj, updates);
    }
  }

  public getRawState(): GameState {
    return this.state;
  }
}
