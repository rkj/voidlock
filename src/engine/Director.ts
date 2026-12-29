import type {
  Enemy,
  SpawnPoint,
  Vector2,
  GameState,
  UseItemCommand,
  MapDefinition} from "@src/shared/types";
import {
  EnemyType,
  CellType,
  MissionType,
} from "@src/shared/types";
import { asEnemyId } from "@src/shared/types/ids";
import type { EnemyId } from "@src/shared/types/ids";
import type { PRNG } from "@src/shared/PRNG";
import type { IDirector, ItemEffectHandler } from "./interfaces/IDirector";
import {
  DIRECTOR,
  INTRO_MISSION,
} from "./config/GameConstants";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { createEnemy } from "./createEnemy";
import {
  DIRECTOR_EXPANSION_ROSTER,
  EnemyIntroductionRules,
} from "@src/content/libraries";
import type { OpeningPlacement } from "./OpeningPlacement";
import type { CampaignNodeType } from "@src/shared/campaign_types";

export interface DirectorDeps {
  spawnPoints: SpawnPoint[];
  prng: PRNG;
  onSpawn: (enemy: Enemy) => void;
  itemEffectService: ItemEffectHandler;
  startingThreatLevel?: number;
  map?: MapDefinition;
  startingPoints?: number;
  /** Absent: DIRECTOR.TURN_DURATION_MS. */
  turnDurationMs?: number;
  missionType?: MissionType;
  /** Campaign rank of this mission, zero-based. */
  rank?: number;
  nodeType?: CampaignNodeType;
  squadHasSentry?: boolean;
  /** A custom mission's wave settings. A campaign mission has none. */
  customWaves?: { baseSize: number; growth: number };
  /** The newer enemies that may spawn, each under its introduction rule. */
  roster?: readonly EnemyType[];
  countAlive?: (type: EnemyType) => number;
  /** Every objective is complete or being brought home. */
  objectivesSecured?: () => boolean;
  bossHiveDestroyed?: () => boolean;
  /** The first mission after the tutorial: its own few, late, weak waves. */
  introductory?: boolean;
  placement?: OpeningPlacement;
}

export class Director implements IDirector {
  private turn: number = 0;
  private timeInCurrentTurn: number = 0;
  private readonly turnDuration: number;
  private readonly threatPerTurn: number = DIRECTOR.THREAT_PER_TURN;

  private spawnPoints: SpawnPoint[];
  private onSpawn: (enemy: Enemy) => void;
  private enemyIdCounter: number = 0;
  private prng: PRNG;
  private startingThreatLevel: number;
  private map?: MapDefinition;
  private startingPoints: number;
  private missionType: MissionType;
  private rank: number;
  private nodeType?: CampaignNodeType;
  private squadHasSentry: boolean;
  private customWaves?: { baseSize: number; growth: number };
  private roster: readonly EnemyType[];
  private countAlive: (type: EnemyType) => number;
  private objectivesSecured: () => boolean;
  private bossHiveDestroyed: () => boolean;
  private introductory: boolean;
  private readonly placement?: OpeningPlacement;

  private itemEffectService: ItemEffectHandler;

  constructor({
    spawnPoints = [],
    prng,
    onSpawn,
    itemEffectService,
    startingThreatLevel = 0,
    map,
    startingPoints = DIRECTOR.STARTING_POINTS,
    turnDurationMs = DIRECTOR.TURN_DURATION_MS,
    missionType = MissionType.Default,
    rank = 0,
    nodeType,
    squadHasSentry = false,
    customWaves,
    roster = DIRECTOR_EXPANSION_ROSTER,
    countAlive = () => 0,
    objectivesSecured = () => false,
    bossHiveDestroyed = () => false,
    introductory = false,
    placement,
  }: DirectorDeps) {
    this.spawnPoints = spawnPoints ?? [];
    this.prng = prng;
    this.onSpawn = onSpawn;
    this.itemEffectService = itemEffectService;
    this.startingThreatLevel = startingThreatLevel;
    this.map = map ? { ...map, cells: map.cells || [] } : { width: 10, height: 10, cells: [] };
    this.startingPoints = startingPoints;
    this.introductory = introductory;
    this.placement = placement;
    this.turnDuration = introductory
      ? INTRO_MISSION.TURN_DURATION_MS
      : turnDurationMs;
    this.missionType = missionType;
    this.rank = rank;
    this.nodeType = nodeType;
    this.squadHasSentry = squadHasSentry;
    this.customWaves = customWaves;
    this.roster = roster;
    this.countAlive = countAlive;
    this.objectivesSecured = objectivesSecured;
    this.bossHiveDestroyed = bossHiveDestroyed;

    // Initialize turn and time based on starting threat level
    // Threat = (turn + progress) * 10
    this.turn = Math.floor(startingThreatLevel / this.threatPerTurn);
    const progress =
      (startingThreatLevel % this.threatPerTurn) / this.threatPerTurn;
    this.timeInCurrentTurn = progress * this.turnDuration;
  }

  public getState() {
    return {
      turn: this.turn,
      timeInCurrentTurn: this.timeInCurrentTurn,
      enemyIdCounter: this.enemyIdCounter,
    };
  }

  public setState(state: {
    turn: number;
    timeInCurrentTurn: number;
    enemyIdCounter: number;
  }) {
    this.turn = state.turn;
    this.timeInCurrentTurn = state.timeInCurrentTurn;
    this.enemyIdCounter = state.enemyIdCounter;
  }

  public preSpawn() {
    if (this.missionType === MissionType.Prologue) {
      if (this.spawnPoints.length > 0) {
        const spawnPoint = this.spawnPoints[0];
        const jitter = MathUtils.getDeterministicJitter(this.enemyIdCounter);
        const pos = {
          x: spawnPoint.pos.x + 0.5 + jitter.x,
          y: spawnPoint.pos.y + 0.5 + jitter.y,
        };
        const enemy = this.createEnemy(
          asEnemyId("tutorial-enemy"),
          pos,
          EnemyType.Tutorial,
          1,
        );
        this.onSpawn({ ...enemy, awaitsOrder: "IGNORE" });
      }
      return;
    }
    // 1. Spend Starting Points Budget (Pre-spawning at mission start)
    // Placement: Rooms only, NOT in player quadrant.
    if (this.startingPoints > 0 && this.map) {
      this.preSpawnFromPoints();
    }

    // 2. Legacy pre-spawning based on starting threat (if any)
    // If starting threat is > 10%, enemies are pre-spawned and autonomously roaming.
    const completedTurns = Math.floor(
      this.startingThreatLevel / this.threatPerTurn,
    );

    if (this.startingThreatLevel >= 10 && completedTurns > 0) {
      const actualTurn = this.turn;
      for (let t = 1; t <= completedTurns; t++) {
        this.turn = t;
        this.spawnWave(true);
      }
      this.turn = actualTurn;
    }
  }

  private preSpawnFromPoints() {
    if (!this.map) return;

    const midX = this.map.width / 2;
    const midY = this.map.height / 2;

    const getQuadrant = (pos: Vector2) => {
      if (pos.x < midX && pos.y < midY) return 0;
      if (pos.x >= midX && pos.y < midY) return 1;
      if (pos.x < midX && pos.y >= midY) return 2;
      return 3;
    };

    const playerQuads = new Set<number>();
    if (this.map.squadSpawn) playerQuads.add(getQuadrant(this.map.squadSpawn));
    if (this.map.squadSpawns) {
      this.map.squadSpawns.forEach((ss) => playerQuads.add(getQuadrant(ss)));
    }

    const validRoomCells = this.map.cells.filter((c) => {
      if (c.type !== CellType.Floor || !c.roomId) return false;
      if (c.roomId.startsWith("corridor-")) return false;
      const q = getQuadrant(c);
      return !playerQuads.has(q);
    });

    if (validRoomCells.length === 0) return;

    let budget = this.startingPoints;
    while (budget > 0) {
      // Pre-spawning at threat 0
      const type = this.selectEnemyTypeForThreat(0, budget);
      if (!type) break;

      const difficulty = this.getDifficultyForType(type);
      if (difficulty > budget) break;

      const jitter = MathUtils.getDeterministicJitter(this.enemyIdCounter);
      const candidates = this.placement?.(validRoomCells, jitter) ?? validRoomCells;
      const cell = candidates[this.prng.nextInt(0, candidates.length - 1)];

      const pos = {
        x: cell.x + 0.5 + jitter.x,
        y: cell.y + 0.5 + jitter.y,
      };

      const enemy = this.createEnemy(
        asEnemyId(`enemy-pre-${this.enemyIdCounter++}`),
        pos,
        type,
        difficulty,
      );
      this.onSpawn(enemy);
      budget -= difficulty;
    }
  }

  public update(dt: number) {
    if (this.missionType === MissionType.Prologue) return;
    this.timeInCurrentTurn += dt;

    while (this.timeInCurrentTurn >= this.turnDuration) {
      this.timeInCurrentTurn -= this.turnDuration;
      this.turn++;
      this.spawnWave();
    }
  }

  public getThreatLevel(): number {
    const progress = this.timeInCurrentTurn / this.turnDuration;
    return (this.turn + progress) * this.threatPerTurn;
  }

  public handleUseItem(state: GameState, cmd: UseItemCommand) {
    this.itemEffectService.handleUseItem(state, cmd);
  }

  private spawnWave(opening = false) {
    if (this.spawnPoints.length === 0 || this.turn === 0) return;
    if (this.introductory) {
      this.spawnIntroWave();
      return;
    }
    if (!this.customWaves && DIRECTOR.BOSS_HIVE_ENDS_WAVES && this.bossHiveDestroyed()) return;

    // Use turn-based threat to ensure discrete scaling at every 10% boundary

    const currentThreat = this.turn * this.threatPerTurn;

    let remainingBudget = this.waveBudget(currentThreat);

    let spawnedInWave = 0;

    // Tier Locking:

    // Threat < THREAT_LOW: Only weak enemies allowed.

    // Threat THREAT_LOW to THREAT_HIGH: Up to medium enemies allowed.

    // Threat > THREAT_HIGH: All archetypes allowed.

    while (remainingBudget > 0 && spawnedInWave < DIRECTOR.WAVE_CAP) {
      const type = this.selectEnemyTypeForThreat(
        currentThreat,
        remainingBudget,
      );

      if (!type) break;

      const difficulty = this.getDifficultyForType(type);

      if (difficulty > remainingBudget) break;

      this.spawnOneEnemyOfType(type, difficulty, opening);

      remainingBudget -= difficulty;

      spawnedInWave++;
    }
  }

  private spawnIntroWave() {
    const since = this.turn - INTRO_MISSION.FIRST_WAVE_TURN;
    if (since < 0 || since % INTRO_MISSION.WAVE_PERIOD_TURNS !== 0) return;

    const room = INTRO_MISSION.MAX_ALIVE - this.countAlive(EnemyType.XenoMite);
    for (let i = 0; i < Math.min(INTRO_MISSION.WAVE_SIZE, room); i++) {
      this.spawnOneEnemyOfType(EnemyType.XenoMite, DIRECTOR.DIFFICULTY_EASY);
    }
  }

  /** Points offered by the wave at this threat. Unspent points are lost. */
  private waveBudget(threat: number): number {
    const unscaled = Math.floor((threat / 10) * DIRECTOR.POINT_GROWTH_RATE);
    if (this.customWaves) {
      const wave = threat / this.threatPerTurn;
      return this.shapeCustomWave(unscaled, wave, this.customWaves);
    }
    let points = Math.ceil(unscaled / DIRECTOR.WAVE_BUDGET_DIVISOR);
    if (DIRECTOR.WAVE_POINT_CAP >= 0) {
      points = Math.min(points, DIRECTOR.WAVE_POINT_CAP);
    }
    if (DIRECTOR.SECURED_WAVE_POINT_CAP >= 0 && this.objectivesSecured()) {
      points = Math.min(points, DIRECTOR.SECURED_WAVE_POINT_CAP);
    }
    return points;
  }

  /**
   * Each point of Base Wave Size above the default adds a point to every wave,
   * and Wave Growth is the points each later wave adds (voidlock-n1fx6,
   * voidlock-a80gg). At the defaults the standard budget comes back unchanged.
   */
  private shapeCustomWave(
    points: number,
    wave: number,
    { baseSize, growth }: { baseSize: number; growth: number },
  ): number {
    const shaped =
      points +
      (baseSize - DIRECTOR.CUSTOM_BASE_WAVE_SIZE) +
      (growth - DIRECTOR.CUSTOM_WAVE_GROWTH) * (wave - 1);
    // Tenths of growth must not lose a point to rounding
    return Math.max(0, Math.floor(shaped + 1e-9));
  }

  private selectEnemyTypeForThreat(
    threat: number,

    budget: number,
  ): EnemyType | null {
    // Define available types based on threat tiers

    let availableTypes: { type: EnemyType; cost: number }[] = [];

    if (threat < DIRECTOR.THREAT_LOW) {
      // Tier 1: Only weak enemies

      availableTypes = [
        { type: EnemyType.XenoMite, cost: DIRECTOR.DIFFICULTY_EASY },
      ];
    } else if (threat < DIRECTOR.THREAT_HIGH) {
      // Tier 2: Up to medium enemies

      availableTypes = [
        { type: EnemyType.XenoMite, cost: DIRECTOR.DIFFICULTY_EASY },

        { type: EnemyType.WarriorDrone, cost: DIRECTOR.DIFFICULTY_MEDIUM },

        { type: EnemyType.SpitterAcid, cost: DIRECTOR.DIFFICULTY_MEDIUM },

        { type: EnemyType.PraetorianGuard, cost: this.getDifficultyForType(EnemyType.PraetorianGuard) },
      ];
    } else {
      // Tier 3: All archetypes

      availableTypes = [
        { type: EnemyType.XenoMite, cost: DIRECTOR.DIFFICULTY_EASY },

        { type: EnemyType.WarriorDrone, cost: DIRECTOR.DIFFICULTY_MEDIUM },

        { type: EnemyType.SpitterAcid, cost: DIRECTOR.DIFFICULTY_MEDIUM },

        { type: EnemyType.PraetorianGuard, cost: this.getDifficultyForType(EnemyType.PraetorianGuard) },

        { type: EnemyType.SwarmMelee, cost: DIRECTOR.DIFFICULTY_EASY },
      ];
    }

    // The newer types share the budget and the draw with the old ones
    for (const type of this.roster) {
      const rule = EnemyIntroductionRules[type];
      if (
        rule &&
        (this.rank >= rule.minRank ||
          (rule.elite && this.nodeType === "Elite")) &&
        threat >= rule.minThreat &&
        (!rule.needsSentry || this.squadHasSentry) &&
        this.countAlive(type) < rule.maxAlive
      ) {
        availableTypes.push({ type, cost: rule.cost });
      }
    }

    // Filter by what we can afford
    const affordable = availableTypes.filter((a) => a.cost <= budget);
    if (affordable.length === 0) return null;

    // Pick a random type from affordable list
    // Use weighted selection similar to original intent but restricted to affordable
    if (threat < DIRECTOR.THREAT_LOW) {
      return EnemyType.XenoMite;
    } 
      // Weighted among affordable
      if (affordable.length === 1) return affordable[0].type;

      // Simple uniform selection among affordable for now to guarantee spending budget,
      // or we could implement a better weighted shuffle.
      // Actually, let's just pick one randomly from affordable.
      return affordable[this.prng.nextInt(0, affordable.length - 1)].type;
    
  }
  private getDifficultyForType(type: EnemyType): number {
    const rule = EnemyIntroductionRules[type];
    if (rule) return rule.cost;
    if (type === EnemyType.WarriorDrone || type === EnemyType.SpitterAcid) {
      return DIRECTOR.DIFFICULTY_MEDIUM;
    } if (type === EnemyType.PraetorianGuard) {
      return this.customWaves ? DIRECTOR.CUSTOM_DIFFICULTY_HARD : DIRECTOR.DIFFICULTY_HARD;
    }
    return DIRECTOR.DIFFICULTY_EASY;
  }

  private createEnemy(
    id: EnemyId,
    pos: Vector2,
    type: EnemyType,
    difficulty: number,
  ): Enemy {
    const jitter = MathUtils.getDeterministicJitter(this.enemyIdCounter);
    const enemy = createEnemy({ id, type, pos, jitter, difficulty });
    return this.introductory && type === EnemyType.XenoMite
      ? { ...enemy, damage: INTRO_MISSION.MITE_DAMAGE }
      : enemy;
  }

  private spawnOneEnemyOfType(type: EnemyType, difficulty: number, opening = false) {
    const jitter = MathUtils.getDeterministicJitter(this.enemyIdCounter);
    const candidates = opening && this.placement
      ? this.placement(this.spawnPoints.map((spawn) => spawn.pos), jitter)
      : undefined;
    const posCell = candidates
      ? candidates[this.prng.nextInt(0, candidates.length - 1)]
      : this.spawnPoints[this.prng.nextInt(0, this.spawnPoints.length - 1)].pos;

    const pos = {
      x: posCell.x + 0.5 + jitter.x,
      y: posCell.y + 0.5 + jitter.y,
    };

    const enemy = this.createEnemy(
      asEnemyId(`enemy-${this.enemyIdCounter++}`),
      pos,
      type,
      difficulty,
    );
    this.onSpawn(enemy);
  }
}
