import type {
  MapDefinition,
  GameState,
  Objective,
  SquadConfig,
  CampaignNodeType,
  Vector2} from "@src/shared/types";
import {
  MissionType,
  CellType,
  UnitState,
  EnemyType,
  CommandType,
} from "@src/shared/types";
import { asEnemyId } from "@src/shared/types/ids";
import type { PRNG } from "@src/shared/PRNG";
import { isIntroNodeId } from "@src/shared/campaign_types";
import type { MissionTuning } from "@src/shared/campaign_types";
import type { OpeningPlacement } from "@src/engine/OpeningPlacement";
import type { Graph } from "@src/engine/Graph";
import { Pathfinder } from "@src/engine/Pathfinder";
import { LineOfSight } from "@src/engine/LineOfSight";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { MapUtils } from "@src/shared/utils/MapUtils";
import type { EnemyManager } from "./EnemyManager";
import type { LootManager } from "./LootManager";
import { PlacementValidator } from "@src/engine/generators/PlacementValidator";
import {
  isCellVisible,
  isCellDiscovered,
  markCellDiscovered,
} from "@src/shared/VisibilityUtils";
import { HIVE, SCRAP_REWARDS, MISSION_SCALING } from "@src/engine/config/GameConstants";
import { isVipExtracting, isVipLost } from "@src/engine/ai/behaviors/BehaviorUtils";

export interface SetupMissionParams {
  state: GameState;
  map: MapDefinition;
  enemyManager: EnemyManager;
  squadConfig?: SquadConfig;
  nodeType?: CampaignNodeType;
  lootManager?: LootManager;
  /** The map's grid, for the placement switches that go by walking distance. */
  graph?: Graph;
  tuning?: MissionTuning;
  placement?: OpeningPlacement;
}

interface SetupContext {
  state: GameState;
  map: MapDefinition;
  validator: PlacementValidator;
  nodeType: CampaignNodeType | undefined;
  enemyManager: EnemyManager;
  missionType: MissionType;
  graph: Graph | undefined;
  tuning: MissionTuning | undefined;
  placement: OpeningPlacement | undefined;
}

export class MissionManager {
  constructor(
    private missionType: MissionType,
    private prng: PRNG,
  ) {}

  public setupMission(params: SetupMissionParams) {
    const { state, map, enemyManager, squadConfig, nodeType, lootManager } = params;
    const missionType = this.missionType;
    const ctx: SetupContext = {
      state,
      map,
      validator: PlacementValidator.fromMap(map),
      nodeType,
      enemyManager,
      missionType,
      graph: params.graph,
      tuning: params.tuning,
      placement: params.placement,
    };

    const isRecoverMission = this.isRecoverMission(missionType, nodeType);
    // A campaign Combat node has one primary objective (voidlock-t8hkh)
    const recoverLimit =
      missionType === MissionType.Default && state.campaignNodeId && nodeType !== "Boss" && nodeType !== "Elite"
        ? 1
        : Infinity;
    const { objectives, bonusLootPositions } = this.classifyMapObjectives(map, isRecoverMission ? recoverLimit : 0, missionType);

    this.spawnBonusLoot(state, lootManager, missionType, [...(map.bonusLoot ?? []), ...bonusLootPositions]);

    if (missionType === MissionType.Prologue) {
      state.objectives = objectives;
      return;
    }

    const hasVipInSquad = squadConfig?.soldiers?.some((s) => s.archetypeId === "vip") ?? false;
    state.objectives = this.limitCarriedObjectives(
      this.buildObjectives(objectives, hasVipInSquad, ctx),
      squadConfig,
    );

    this.setupDestroyHiveMission(ctx);
  }

  /**
   * A soldier carries one objective and cannot return after extracting, so the
   * mission starts with no more carried objectives than deployed soldiers
   * (VIPs do not carry), and always with at least one.
   */
  private limitCarriedObjectives(
    objectives: Objective[],
    squadConfig: SquadConfig | undefined,
  ): Objective[] {
    if (!squadConfig) return objectives;
    let room = Math.max(1, squadConfig.soldiers.filter((s) => s.archetypeId !== "vip").length);
    return objectives.filter((o) => !o.carryRequired || room-- > 0);
  }

  private isRecoverMission(
    missionType: MissionType,
    nodeType?: CampaignNodeType,
  ): boolean {
    return (
      missionType === MissionType.ExtractArtifacts ||
      missionType === MissionType.RecoverIntel ||
      missionType === MissionType.Default ||
      missionType === MissionType.Prologue ||
      nodeType === "Boss" ||
      nodeType === "Elite"
    );
  }

  private classifyMapObjectives(
    map: MapDefinition,
    recoverLimit: number,
    missionType: MissionType,
  ): { objectives: Objective[]; bonusLootPositions: Vector2[] } {
    const objectives: Objective[] = [];
    const bonusLootPositions: Vector2[] = [];

    let recoverRoom = recoverLimit;
    (map.objectives ?? []).forEach((obj) => {
      const carryRequired = obj.carryRequired !== undefined
        ? obj.carryRequired
        : (obj.id.includes("artifact") || obj.id.includes("prologue-disk") || (missionType === MissionType.Prologue && (obj.id.startsWith("obj-") || obj.kind === "Recover")));
      // Search & Recover asks only for what is carried out (voidlock-cp56a)
      const optionalDisk = missionType === MissionType.ExtractArtifacts && !carryRequired;
      if (obj.kind === "Recover" && (optionalDisk || recoverRoom-- <= 0)) {
        if (obj.targetCell) {
          bonusLootPositions.push(obj.targetCell);
        }
      } else {
        let objective: Objective;
        if (obj.kind === "Recover") {
          if (!obj.targetCell) {
            throw new Error(`Recover objective ${obj.id} is missing targetCell`);
          }
          objective = {
            id: obj.id,
            kind: "Recover",
            targetCell: obj.targetCell,
            state: "Pending",
            carryRequired,
          };
        } else if (obj.kind === "Kill") {
          if (!obj.targetEnemyId) {
            throw new Error(`Kill objective ${obj.id} is missing targetEnemyId`);
          }
          objective = {
            id: obj.id,
            kind: "Kill",
            targetEnemyId: obj.targetEnemyId,
            state: "Pending",
            carryRequired,
          };
        } else {
          objective = {
            id: obj.id,
            kind: "Escort",
            targetCell: obj.targetCell,
            targetEnemyId: obj.targetEnemyId,
            state: "Pending",
            carryRequired,
          };
        }
        objectives.push(objective);
      }
    });

    return { objectives, bonusLootPositions };
  }

  private spawnBonusLoot(
    state: GameState,
    lootManager: LootManager | undefined,
    missionType: MissionType,
    allBonusLoot: Vector2[],
  ): void {
    if (allBonusLoot.length === 0 || !lootManager) return;
    const lootType = missionType === MissionType.Prologue ? "medkit" : "scrap_crate";
    allBonusLoot.forEach((pos) => {
      lootManager.spawnLoot(state, lootType, pos);
    });
  }

  private buildObjectives(
    initialObjectives: Objective[],
    hasVipInSquad: boolean,
    ctx: SetupContext,
  ): Objective[] {
    const { missionType, nodeType, map } = ctx;
    const objectives = [...initialObjectives];

    if (missionType === MissionType.EscortVIP || hasVipInSquad) {
      if (!objectives.some((o) => o.kind === "Escort")) {
        objectives.push({
          id: "obj-escort",
          kind: "Escort",
          state: "Pending",
          targetCell: map.extraction,
          carryRequired: false,
        });
      }
    }

    const needsSpecialObjectives =
      missionType === MissionType.ExtractArtifacts ||
      missionType === MissionType.RecoverIntel ||
      nodeType === "Boss" ||
      nodeType === "Elite";

    if (!needsSpecialObjectives) return objectives;

    return this.applySpecialObjectives(objectives, ctx);
  }

  private applySpecialObjectives(objectives: Objective[], ctx: SetupContext): Objective[] {
    const { missionType, nodeType, map, validator } = ctx;
    let result = [...objectives];

    if (nodeType === "Boss" || nodeType === "Elite") {
      const escortObjectives = result.filter((o) => o.kind === "Escort");
      result = [...escortObjectives];
    }

    if (missionType === MissionType.RecoverIntel) {
      result = this.capRecoverIntelObjectives(result);
    }

    const extraction = map.extraction ?? { x: 0, y: 0 };
    const floors = map.cells.filter((c) => c.type === CellType.Floor);
    let candidates = this.shuffledCandidates(floors, extraction, validator, map);
    if (
      missionType === MissionType.ExtractArtifacts &&
      ctx.state.campaignNodeId &&
      !isIntroNodeId(ctx.state.campaignNodeId) &&
      MISSION_SCALING.SEARCH_PICKUPS_NEAR_EXTRACTION
    ) {
      candidates = this.nearExtractionFirst(candidates, extraction, ctx);
    }

    // An empty preferred pool must still yield an artifact on a cramped map.
    if (
      missionType === MissionType.ExtractArtifacts &&
      candidates.length === 0 &&
      !result.some((objective) => objective.carryRequired)
    ) {
      const walks = ctx.graph && this.pathfinder(ctx.graph, map).walkingSteps([extraction]);
      const reachable = walks ? floors.filter((cell) => walks.has(`${cell.x},${cell.y}`)) : floors;
      const fallback = this.fallbackObjectiveCell(reachable, extraction, validator);
      if (fallback) candidates.push(fallback);
    }

    const idPrefix = this.getObjectiveIdPrefix(missionType, nodeType);
    const targetCount = this.getTargetCount(
      result, missionType, nodeType, candidates.length, !!ctx.state.campaignNodeId,
    );
    // The tutorial taught one pickup: the mission after it asks for one
    const recoverCount = isIntroNodeId(ctx.state.campaignNodeId)
      ? Math.min(1, targetCount)
      : this.getRecoverCount(targetCount, nodeType);

    // A map too small for the preferred distance still gets one objective
    if (candidates.length === 0 && recoverCount > 0) {
      const cell = this.fallbackObjectiveCell(floors, extraction, validator);
      if (cell) candidates.push(cell);
    }

    // A hand-written map may already use some of these ids (voidlock-yb32n)
    let next = 0;
    const freeId = () => {
      while (result.some((o) => o.id === `${idPrefix}-${next}`)) next++;
      return `${idPrefix}-${next}`;
    };

    for (let i = 0; i < Math.min(recoverCount, candidates.length); i++) {
      result.push({
        id: freeId(),
        kind: "Recover",
        state: "Pending",
        targetCell: { x: candidates[i].x, y: candidates[i].y },
        carryRequired: idPrefix === "artifact",
      });
    }

    if (nodeType === "Boss" || nodeType === "Elite") {
      this.addHiveObjective({ objectives: result, floors, extraction, nodeType, ctx });
    }

    return result;
  }

  private capRecoverIntelObjectives(objectives: Objective[]): Objective[] {
    const recoverObjectives = objectives.filter((o) => o.kind === "Recover");
    if (recoverObjectives.length <= MISSION_SCALING.MAX_DATA_DISKS) return objectives;

    const nonRecoverObjectives = objectives.filter((o) => o.kind !== "Recover");
    return [...nonRecoverObjectives, ...recoverObjectives.slice(0, MISSION_SCALING.MAX_DATA_DISKS)];
  }

  private shuffledCandidates(
    floors: MapDefinition["cells"],
    extraction: Vector2,
    validator: PlacementValidator,
    map: MapDefinition,
  ): MapDefinition["cells"] {
    const candidates = floors.filter((c) => {
      if (validator.isCellOccupied(c)) return false;
      return (
        MathUtils.getDistance(c, extraction) >
        map.width * MISSION_SCALING.DISTANCE_EXTRACTION_FACTOR
      );
    });

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = this.prng.nextInt(0, i);
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    return candidates;
  }

  /**
   * The shuffled candidates within one map width in walking steps from
   * extraction, then the other reachable ones. The legacy setting adds two
   * steps to the preferred distance. Each group keeps its shuffled order.
   */
  private nearExtractionFirst(
    candidates: MapDefinition["cells"],
    extraction: Vector2,
    { map, graph }: Pick<SetupContext, "map" | "graph">,
  ): MapDefinition["cells"] {
    if (!graph) return candidates;
    const steps = this.pathfinder(graph, map).walkingSteps([extraction]);
    const rank = (c: Vector2) => {
      const distance = steps.get(`${c.x},${c.y}`);
      if (distance === undefined) return 2;
      const margin = MISSION_SCALING.SEARCH_PICKUPS_WITHIN_MAP_WIDTH ? 0 : 2;
      return distance <= map.width + margin ? 0 : 1;
    };
    // A stable sort keeps the draw's order inside each group
    return [...candidates].sort((a, b) => rank(a) - rank(b));
  }

  private pathfinder(graph: Graph, map: MapDefinition): Pathfinder {
    return new Pathfinder(
      graph,
      new Map(map.doors?.map((door) => [door.id, door])),
    );
  }

  /**
   * The legal boss rooms from which the squad is near enough to a firing
   * position: at most `maxSteps` walking steps from insertion. When none is,
   * the nearest ones.
   */
  private nearBossRooms(
    rooms: MapDefinition["cells"],
    maxSteps: number,
    { map, graph }: Pick<SetupContext, "map" | "graph">,
  ): MapDefinition["cells"] {
    if (!graph || rooms.length === 0) return rooms;
    const spawns = MapUtils.getSquadSpawns(map);
    const starts = spawns.length > 0 ? spawns : map.extraction ? [map.extraction] : [];
    const steps = this.pathfinder(graph, map).walkingSteps(starts);
    // A door is opened on the way, so it does not hide the hive
    const los = new LineOfSight(
      graph,
      new Map(
        map.doors?.map((door) => [door.id, { ...door, state: "Open" as const }]),
      ),
    );
    const reachable = map.cells
      .map((cell) => ({ cell, steps: steps.get(`${cell.x},${cell.y}`) }))
      .filter((c): c is { cell: typeof c.cell; steps: number } => c.steps !== undefined)
      .sort((a, b) => a.steps - b.steps);

    const center = (c: Vector2) => ({ x: c.x + 0.5, y: c.y + 0.5 });
    const distances = rooms.map((room) => {
      const firing = reachable.find(
        ({ cell }) =>
          !MathUtils.sameCellPosition(cell, room) &&
          MathUtils.getDistance(center(cell), center(room)) <=
            HIVE.BOSS_FIRING_RANGE &&
          los.hasLineOfFire(center(cell), center(room)),
      );
      return firing?.steps ?? Infinity;
    });
    const limit = Math.max(maxSteps, Math.min(...distances));
    return rooms.filter((_, i) => distances[i] <= limit);
  }

  private getObjectiveIdPrefix(
    missionType: MissionType,
    nodeType: CampaignNodeType | undefined,
  ): string {
    if (missionType === MissionType.ExtractArtifacts) return "artifact";
    if (missionType === MissionType.RecoverIntel) return "intel";
    if (nodeType === "Boss") return "boss";
    return "elite";
  }

  private getTargetCount(
    objectives: Objective[],
    missionType: MissionType,
    nodeType: CampaignNodeType | undefined,
    candidateCount: number,
    campaign: boolean,
  ): number {
    const count =
      nodeType === "Boss"
        ? MISSION_SCALING.OBJECTIVE_COUNT_BOSS
        : nodeType === "Elite"
          ? MISSION_SCALING.OBJECTIVE_COUNT_ELITE
          : Math.min(campaign ? MISSION_SCALING.OBJECTIVE_COUNT_DEFAULT : 3, candidateCount);

    if (missionType !== MissionType.RecoverIntel) return count;

    const currentRecoverCount = objectives.filter((o) => o.kind === "Recover").length;
    return Math.max(0, MISSION_SCALING.MAX_DATA_DISKS - currentRecoverCount);
  }

  private getRecoverCount(targetCount: number, nodeType: CampaignNodeType | undefined): number {
    if (nodeType === "Boss") return Math.min(targetCount, MISSION_SCALING.RECOVER_COUNT_BOSS);
    if (nodeType === "Elite") return Math.min(targetCount, MISSION_SCALING.RECOVER_COUNT_ELITE);
    return targetCount;
  }

  private addHiveObjective({
    objectives,
    floors,
    extraction,
    nodeType,
    ctx,
  }: {
    objectives: Objective[];
    floors: MapDefinition["cells"];
    extraction: Vector2;
    nodeType: CampaignNodeType;
    ctx: Pick<
      SetupContext,
      "state" | "validator" | "map" | "enemyManager" | "graph" | "tuning" | "placement"
    >;
  }): void {
    const { state, validator, map, enemyManager, tuning } = ctx;
    let roomCandidates = floors.filter((c) => {
      if (validator.isCellOccupied(c)) return false;
      if (!c.roomId?.startsWith("room-")) return false;
      return (
        MathUtils.getDistance(c, extraction) >
        map.width * MISSION_SCALING.DISTANCE_HIVE_FACTOR
      );
    });

    if (nodeType === "Boss" && tuning?.bossRoomMaxSteps !== undefined) {
      roomCandidates = this.nearBossRooms(
        roomCandidates,
        tuning.bossRoomMaxSteps,
        ctx,
      );
    }

    if (ctx.placement) {
      const free = floors.filter((cell) => !validator.isCellOccupied(cell));
      roomCandidates = ctx.placement(roomCandidates, undefined, free);
    }
    const hiveLoc =
      roomCandidates.length > 0
        ? roomCandidates[this.prng.nextInt(0, roomCandidates.length - 1)]
        : this.fallbackObjectiveCell(floors, extraction, validator);
    if (!hiveLoc) return;
    const hiveId = asEnemyId(nodeType === "Boss" ? "boss-hive" : "elite-hive");
    const hp =
      nodeType === "Boss" ? (tuning?.bossHiveHp ?? HIVE.BOSS_HP) : HIVE.ELITE_HP;
    const difficulty = nodeType === "Boss" ? HIVE.BOSS_DIFFICULTY : HIVE.ELITE_DIFFICULTY;

    enemyManager.addEnemy(state, {
      id: hiveId,
      pos: { x: hiveLoc.x + 0.5, y: hiveLoc.y + 0.5 },
      hp,
      maxHp: hp,
      type: EnemyType.Hive,
      damage: 0,
      fireRate: 1000,
      accuracy: 100,
      attackRange: 0,
      speed: 0,
      difficulty,
      state: UnitState.Idle,
    });

    objectives.push({
      id: `obj-${hiveId}`,
      kind: "Kill",
      state: "Pending",
      targetEnemyId: hiveId,
      carryRequired: false,
    });
  }

  /**
   * The floor cell farthest from extraction, preferring unoccupied ones, for
   * maps where no cell passes the placement filters. A mission without its
   * objective would be won at once (voidlock-ksgfo). Draws nothing from the
   * PRNG, so maps that were already valid keep their layout.
   */
  private fallbackObjectiveCell(
    floors: MapDefinition["cells"],
    extraction: Vector2,
    validator: PlacementValidator,
  ): MapDefinition["cells"][number] | undefined {
    const free = floors.filter((c) => !validator.isCellOccupied(c));
    const pool = free.length > 0 ? free : floors;
    return [...pool].sort(
      (a, b) =>
        MathUtils.getDistance(b, extraction) -
        MathUtils.getDistance(a, extraction),
    )[0];
  }

  private setupDestroyHiveMission(ctx: SetupContext): void {
    const { state, map, validator, nodeType, enemyManager } = ctx;

    if (
      this.missionType !== MissionType.DestroyHive ||
      nodeType === "Boss" ||
      nodeType === "Elite"
    ) {
      return;
    }

    const floors = map.cells.filter((c) => c.type === CellType.Floor);
    const extraction = map.extraction ?? { x: 0, y: 0 };
    let candidates = floors.filter((c) => {
      if (validator.isCellOccupied(c)) return false;
      if (!c.roomId?.startsWith("room-")) return false;
      return (
        MathUtils.getDistance(c, extraction) >
        map.width * MISSION_SCALING.DISTANCE_HIVE_FACTOR
      );
    });

    if (ctx.placement) {
      const free = floors.filter((cell) => !validator.isCellOccupied(cell));
      candidates = ctx.placement(candidates, undefined, free);
    }
    const hiveLoc =
      candidates.length > 0
        ? candidates[this.prng.nextInt(0, candidates.length - 1)]
        : this.fallbackObjectiveCell(floors, extraction, validator);
    if (!hiveLoc) return;
    const hiveId = asEnemyId("enemy-hive");

    enemyManager.addEnemy(state, {
      id: hiveId,
      pos: { x: hiveLoc.x + 0.5, y: hiveLoc.y + 0.5 },
      hp: HIVE.NORMAL_HP,
      maxHp: HIVE.NORMAL_HP,
      type: EnemyType.Hive,
      damage: 0,
      fireRate: 1000,
      accuracy: 100,
      attackRange: 0,
      speed: 0,
      difficulty: HIVE.NORMAL_DIFFICULTY,
      state: UnitState.Idle,
    });

    state.objectives.push({
      id: "obj-hive",
      kind: "Kill",
      state: "Pending",
      targetEnemyId: hiveId,
      carryRequired: false,
    });
  }

  public updateObjectives(state: GameState) {
    state.objectives = state.objectives.map((obj) => {
      const newObj = this.updateObjectiveVisibility(obj, state);
      const updated = this.updateObjectiveCompletion(newObj, state);
      return this.rewardCompletedObjective(updated, state);
    });
  }

  private updateObjectiveVisibility(obj: Objective, state: GameState): Objective {
    if (obj.visible) return obj;

    const pos = MapUtils.resolveObjectivePosition(obj, state.enemies);
    if (!pos) return obj;

    const cell = MathUtils.toCellCoord(pos);
    const shouldBeVisible = obj.targetCell
      ? isCellDiscovered(state, cell.x, cell.y)
      : isCellVisible(state, cell.x, cell.y);

    if (!shouldBeVisible) return obj;
    return { ...obj, visible: true };
  }

  private updateObjectiveCompletion(obj: Objective, state: GameState): Objective {
    if (obj.kind === "Escort" || obj.id === "obj-escort") {
      return this.updateEscortObjective(obj, state);
    }

    if (obj.state !== "Completed" && obj.kind === "Kill" && obj.targetEnemyId) {
      const enemy = state.enemies.find((e) => e.id === obj.targetEnemyId);
      if (!enemy || enemy.hp <= 0) {
        return { ...obj, state: "Completed" };
      }
    }

    return obj;
  }

  private updateEscortObjective(obj: Objective, state: GameState): Objective {
    const vips = state.units.filter((u) => u.archetypeId === "vip");
    const allVipsExtracted = vips.length > 0 && vips.every((v) => v.state === UnitState.Extracted);
    const anyVipDead = vips.some((v) => v.state === UnitState.Dead);

    if (allVipsExtracted && obj.state !== "Completed") {
      return { ...obj, state: "Completed" };
    }
    if (anyVipDead && obj.state !== "Failed") {
      return { ...obj, state: "Failed" };
    }
    return obj;
  }

  private rewardCompletedObjective(obj: Objective, state: GameState): Objective {
    if (obj.state !== "Completed" || obj.scrapRewarded) return obj;

    const multiplier = this.getScrapMultiplier(state);

    if (
      obj.kind === "Kill" &&
      (obj.targetEnemyId === "enemy-hive" ||
        obj.targetEnemyId === "boss-hive" ||
        obj.targetEnemyId === "elite-hive")
    ) {
      state.stats.scrapGained += SCRAP_REWARDS.HIVE_DESTROY * multiplier;
    } else if (obj.kind === "Escort" || obj.id === "obj-escort") {
      state.stats.scrapGained += SCRAP_REWARDS.ESCORT_COMPLETE * multiplier;
    } else {
      state.stats.scrapGained += SCRAP_REWARDS.OBJECTIVE_COMPLETE * multiplier;
    }

    return { ...obj, scrapRewarded: true };
  }

  private getScrapMultiplier(state: GameState): number {
    if (state.nodeType === "Boss") return MISSION_SCALING.BOSS_MULTIPLIER;
    if (state.nodeType === "Elite") return MISSION_SCALING.ELITE_MULTIPLIER;
    return MISSION_SCALING.NORMAL_MULTIPLIER;
  }

  public checkWinLoss(state: GameState) {
    // Once the squad is gone, only a VIP already extracting on the exit
    // can keep the mission running (voidlock-ncgne, voidlock-y9qhi).
    const squadStillActive = state.units.some(
      (u) =>
        u.archetypeId !== "vip" &&
        u.state !== UnitState.Dead &&
        u.state !== UnitState.Extracted,
    );
    if (squadStillActive) return;
    if (state.units.some((u) => isVipExtracting(u, state.map.extraction))) return;

    // A VIP's death loses the mission, whatever else was done; the squad still
    // has to get out (voidlock-xegcf)
    const allObjectivesComplete =
      !isVipLost(state) &&
      state.objectives.every((o) => o.state === "Completed");

    const multiplier = this.getScrapMultiplier(state);

    const extractedUnits = state.units.filter(
      (u) => u.state === UnitState.Extracted,
    );

    // 1. Check for missions that REQUIRE at least one extraction (Survival missions)
    const isSurvivalMission =
      this.missionType === MissionType.ExtractArtifacts ||
      this.missionType === MissionType.Default ||
      this.missionType === MissionType.EscortVIP ||
      this.missionType === MissionType.Prologue;

    if (allObjectivesComplete) {
      if (isSurvivalMission && extractedUnits.length === 0) {
        // All objectives complete but no one survived extraction -> Lost
        if (state.status !== "Lost") {
          state.stats.scrapGained += SCRAP_REWARDS.MISSION_LOSS_CONSOLATION;
          state.status = "Lost";
        }
      } else if (state.status !== "Won") {
        // Either not a survival mission (Expendable) or someone extracted -> Won
        state.stats.scrapGained += SCRAP_REWARDS.MISSION_WIN * multiplier;
        state.status = "Won";
      }
    } else if (state.status !== "Lost") {
      // Objectives not complete and everyone is off map -> Lost
      state.stats.scrapGained += SCRAP_REWARDS.MISSION_LOSS_CONSOLATION;
      state.status = "Lost";
    }
  }

  /**
   * The tutorial soldier explores by itself only as far as the fight. Once it
   * has seen the alien, where it goes next is the player's to order, or the
   * Move lesson is over before the player can act (voidlock-pc5pa).
   */
  public handlePrologueContact(state: GameState): void {
    if (state.missionType !== MissionType.Prologue) return;
    const seen = state.enemies.some((enemy) => {
      const cell = MathUtils.toCellCoord(enemy.pos);
      return (
        enemy.type === EnemyType.Tutorial &&
        isCellVisible(state, cell.x, cell.y)
      );
    });
    if (!seen) return;

    // A soldier who stops exploring never finds the way out, and Extract is
    // offered only once the exit is known
    const exit = state.map.extraction;
    if (exit) markCellDiscovered(state, exit.x, exit.y);

    state.units = state.units.map((unit) => {
      if (unit.waitsForOrders !== undefined) return unit;
      const waiting = { ...unit, waitsForOrders: true };
      const command = unit.activeCommand;
      // The standing order to explore that every deployment starts with
      if (command?.type === CommandType.EXPLORE) {
        waiting.activeCommand = undefined;
      }
      // A walk it chose for itself ends where it is
      if (command?.type === CommandType.MOVE_TO && command.label === "Exploring") {
        waiting.activeCommand = undefined;
        waiting.activePlan = undefined;
        waiting.explorationTarget = undefined;
        waiting.path = undefined;
        waiting.targetPos = undefined;
        waiting.state = UnitState.Idle;
      }
      return waiting;
    });
  }

  public handlePrologueRescue(state: GameState): void {
    if (state.missionType !== MissionType.Prologue) return;

    let rescued = false;
    const nextUnits = state.units.map((u) => {
      if (u.hp <= 0 && u.state !== UnitState.Dead && u.state !== UnitState.Extracted) {
        rescued = true;
        return {
          ...u,
          hp: Math.floor(u.innateMaxHp * 0.5), // Heal to 50%
          state: UnitState.Idle,
          killedBy: undefined,
          diedAt: undefined,
        };
      }
      return u;
    });

    if (rescued) {
      state.units = nextUnits;
      state.stats.prologueRescues = (state.stats.prologueRescues || 0) + 1;
    }
  }
}
