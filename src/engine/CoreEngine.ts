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
} from "@src/shared/types";
import {
  UnitState,
  MissionType,
  EngineMode,
  CommandType,
} from "@src/shared/types";
import { PRNG } from "../shared/PRNG";
import { Logger } from "@src/shared/Logger";
import { MathUtils } from "../shared/utils/MathUtils";
import { MapUtils } from "../shared/utils/MapUtils";
import { GameGrid } from "./GameGrid";
import { Pathfinder } from "./Pathfinder";
import { LineOfSight } from "./LineOfSight";
import { Director } from "./Director";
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
import { MovementManager } from "./managers/MovementManager";

export class CoreEngine {
  private prng: PRNG;
  private gameGrid: GameGrid;
  private pathfinder: Pathfinder;
  private los: LineOfSight;
  private state: GameState;
  private director!: IDirector;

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

    this.prng = new PRNG(p.seed);
    this.gameGrid = new GameGrid(p.map);
    this.doorManager = new DoorManager(p.map.doors ?? [], this.gameGrid);
    this.pathfinder = new Pathfinder(this.gameGrid.getGraph(), this.doorManager.getDoors());
    this.los = new LineOfSight(this.gameGrid.getGraph(), this.doorManager.getDoors());

    this.movementManager = new MovementManager(this.gameGrid);
    this.enemyManager = new EnemyManager(this.movementManager);
    this.unitManager = new UnitManager({ gameGrid: this.gameGrid, pathfinder: this.pathfinder, movementManager: this.movementManager, los: this.los, agentControlEnabled: p.agentControlEnabled });
    this.turretManager = new TurretManager(this.los);
    this.lootManager = new LootManager();
    this.missionManager = new MissionManager(p.missionType, this.prng);
    this.visibilityManager = new VisibilityManager(this.los);
    this.unitSpawner = new UnitSpawner(this.prng);

    this.commandLog = p.initialCommandLog;
    this.replayIndex = 0;

    this.state = this.buildInitialState(p);
    this.updateEffectiveTimeScale();

    const itemEffectService = new ItemEffectService();
    this.setupDirector({ ...p, itemEffectService });
    this.commandHandler = new CommandHandler(this.unitManager, this.director);

    this.missionManager.setupMission({ state: this.state, map: p.map, enemyManager: this.enemyManager, squadConfig: p.squadConfig, nodeType: p.nodeType, lootManager: this.lootManager });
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
      nodeType: cfg.nodeType,
      campaignNodeId: cfg.campaignNodeId,
      startingPoints: cfg.startingPoints,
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
    nodeType?: string;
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
      nodeType: p.nodeType as GameState["nodeType"],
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
      visibleCells: [],
      discoveredCells: [],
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
      squadInventory: p.squadConfig.inventory || {},
      entityIdCounter: 0,
    };
  }

  private setupDirector(p: {
    map: MapDefinition;
    missionType: MissionType;
    startingThreatLevel: number;
    startingPoints?: number;
    missionDepth: number;
    baseEnemyCount: number;
    enemyGrowthPerMission: number;
    itemEffectService: ItemEffectService;
  }): void {
    const spawnPoints = p.map.spawnPoints ?? [];
    const effectiveStartingPoints =
      p.startingPoints ??
      (p.missionDepth > 0
        ? p.baseEnemyCount + p.missionDepth * p.enemyGrowthPerMission
        : 0);

    this.director = new Director({
      spawnPoints,
      prng: this.prng,
      onSpawn: (enemy) => this.enemyManager.addEnemy(this.state, enemy),
      itemEffectService: p.itemEffectService,
      startingThreatLevel: p.startingThreatLevel,
      map: p.map,
      startingPoints: effectiveStartingPoints,
      missionType: p.missionType,
    });
    this.director.preSpawn();
  }

  private setupSpawnsAndVisibility(p: {
    map: MapDefinition;
    squadConfig: SquadConfig;
    missionType: MissionType;
    skipDeployment: boolean;
  }): void {
    // Mission-specific Spawns
    if (p.missionType === MissionType.EscortVIP) {
      this.spawnVIPsWithReveal(p.map);
    }

    // Spawn units based on squadConfig
    const squadUnits = this.unitSpawner.spawnSquad(p.map, p.squadConfig, p.skipDeployment);
    squadUnits.forEach((unit) => this.addUnit(unit));

    // Reveal spawn area and update initial visibility
    this.revealSpawnArea(p.map);
    this.visibilityManager.updateVisibility(this.state, this.doorManager);
  }

  private spawnVIPsWithReveal(map: MapDefinition): void {
    const vips = this.unitSpawner.spawnVIPs(map);
    vips.forEach((vip) => {
      this.addUnit(vip);
      const cell = MathUtils.toCellCoord(vip.pos);
      const vipCellKey = MathUtils.cellKey(vip.pos);
      if (!(this.state.discoveredCellsSet?.has(vipCellKey) ?? this.state.discoveredCells.includes(vipCellKey))) {
        this.state.discoveredCells.push(vipCellKey);
        if (this.state.gridState) {
          this.state.gridState[cell.y * map.width + cell.x] |= 2;
        }
      }
    });
  }

  private revealSpawnArea(map: MapDefinition): void {
    const spawnRoomIds = new Set<string>();
    MapUtils.getSquadSpawns(map).forEach((sp) => {
      const cell = map.cells.find(
        (c) => c.x === Math.floor(sp.x) && c.y === Math.floor(sp.y),
      );
      if (cell?.roomId) spawnRoomIds.add(cell.roomId);
    });

    if (spawnRoomIds.size > 0) {
      map.cells.forEach((cell) => {
        if (cell.roomId && spawnRoomIds.has(cell.roomId)) {
          const key = `${cell.x},${cell.y}`;
          if (!(this.state.discoveredCellsSet?.has(key) ?? this.state.discoveredCells.includes(key))) {
            this.state.discoveredCells.push(key);
            if (this.state.gridState) {
              this.state.gridState[cell.y * map.width + cell.x] |= 2;
            }
          }
        }
      });
    } else {
      // Fallback: just reveal the specific spawn points if no rooms
      MapUtils.getSquadSpawns(map).forEach((sp) => {
        const cell = MathUtils.toCellCoord(sp);
        const key = MathUtils.cellKey(sp);
        if (!(this.state.discoveredCellsSet?.has(key) ?? this.state.discoveredCells.includes(key))) {
          this.state.discoveredCells.push(key);
          if (this.state.gridState) {
            this.state.gridState[cell.y * map.width + cell.x] |= 2;
          }
        }
      });
    }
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

    if (finalCatchupTick <= 0) return;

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
    while (this.state.t + 16 <= finalCatchupTick) {
      this.state.attackEvents = [];
      this.simulationStep(16);
    }
    this.isCatchingUp = false;
  }

  private hydrateFromSnapshot(snapshot: GameState) {
    const originalMap = this.state.map;
    this.state = {
      ...snapshot,
      units: snapshot.units.map((u) => ({ ...u })),
      enemies: snapshot.enemies.map((e) => ({ ...e })),
      loot: snapshot.loot.map((l) => ({ ...l })),
      mines: snapshot.mines.map((m) => ({ ...m })),
      turrets: snapshot.turrets.map((t) => ({ ...t })),
      objectives: snapshot.objectives.map((o) => ({ ...o })),
      visibleCells: [...snapshot.visibleCells],
      visibleCellsSet: snapshot.visibleCellsSet ? new Set(snapshot.visibleCellsSet) : undefined,
      discoveredCells: [...snapshot.discoveredCells],
      discoveredCellsSet: snapshot.discoveredCellsSet ? new Set(snapshot.discoveredCellsSet) : undefined,
      gridState: snapshot.gridState
        ? new Uint8Array(snapshot.gridState)
        : undefined,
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

    // Advance replayIndex to the correct position for the snapshot time
    this.replayIndex = 0;
    while (
      this.replayIndex < this.commandLog.length &&
      this.commandLog[this.replayIndex].tick <= this.state.t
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
      visibleCells: [...state.visibleCells],
      visibleCellsSet: state.visibleCellsSet ? new Set(state.visibleCellsSet) : undefined,
      discoveredCells: [...state.discoveredCells],
      discoveredCellsSet: state.discoveredCellsSet ? new Set(state.discoveredCellsSet) : undefined,
      gridState: state.gridState ? new Uint8Array(state.gridState) : undefined,

      rngState: this.prng.getSeed(),
      directorState: this.director.getState(),
      stats: { ...state.stats },
      settings: { ...state.settings },
      squadInventory: { ...state.squadInventory },
      map: this.buildMapPayload(state),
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

  private buildMapPayload(state: GameState): GameState["map"] {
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
      doors: Array.from(this.doorManager.getDoors().values()).map((d) => ({
        ...d,
      })),
    };
  }

  public applyCommand(cmd: Command) {
    if (this.state.settings.mode === EngineMode.Simulation) {
      if (!this.isCatchingUp) {
        this.commandLog.push({ tick: this.state.t, command: cmd });
      }
      this.commandHandler.applyCommand(this.state, cmd);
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
      });

      // 7. Turrets
      this.turretManager.update(
        this.state,
        dt,
        this.prng,
        this.unitManager.getCombatManager(),
      );

      // 7.5. Scripted Rescue (Prologue only)
      if (this.state.missionType === MissionType.Prologue) {
        let rescued = false;
        const nextUnits = this.state.units.map((u) => {
          if (u.hp <= 0 && u.state !== UnitState.Dead && u.state !== UnitState.Extracted) {
            rescued = true;
            return {
              ...u,
              hp: Math.floor(u.innateMaxHp * 0.5), // Heal to 50%
              state: UnitState.Idle,
            };
          }
          return u;
        });

        if (rescued) {
          this.state.units = nextUnits;
          this.state.stats.prologueRescues = (this.state.stats.prologueRescues || 0) + 1;
        }
      }

      // 8. Cleanup Death (Must be after both Unit and Enemy updates)
      let statsChanged = false;
      let newCasualties = this.state.stats.casualties;

      const nextUnits = this.state.units.map((unit) => {
        if (unit.hp <= 0 && unit.state !== UnitState.Dead) {
          statsChanged = true;
          newCasualties++;

          const updatedUnit = {
            ...unit,
            state: UnitState.Dead,
            carriedObjectiveId: undefined,
          };

          if (unit.carriedObjectiveId) {
            const objectiveId = unit.carriedObjectiveId;
            this.state.objectives = this.state.objectives.map((o) => {
              if (o.id === objectiveId) {
                const updatedObj = {
                  ...o,
                  state: "Pending" as const,
                  targetCell: MathUtils.toCellCoord(unit.pos),
                };

                if (objectiveId.startsWith("artifact")) {
                  this.lootManager.spawnLoot(
                    this.state,
                    "artifact_heavy",
                    unit.pos,
                    o.id,
                  );
                }
                return updatedObj;
              }
              return o;
            });
          }
          return updatedUnit;
        }
        return unit;
      });

      this.state.units = nextUnits;

      if (statsChanged) {
        this.state.stats = {
          ...this.state.stats,
          casualties: newCasualties,
        };
      }

      // 8. Win/Loss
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
      Logger.error("CRITICAL: Error during simulationStep", error);
      this.state = {
        ...this.state,
        status: "Error",
      };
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
      visibleCells: [...state.visibleCells],
      visibleCellsSet: state.visibleCellsSet ? new Set(state.visibleCellsSet) : undefined,
      discoveredCells: [...state.discoveredCells],
      discoveredCellsSet: state.discoveredCellsSet ? new Set(state.discoveredCellsSet) : undefined,
      gridState: state.gridState ? new Uint8Array(state.gridState) : undefined,
      stats: { ...state.stats },
      settings: { ...state.settings },
      squadInventory: { ...state.squadInventory },
    };
  }
}
