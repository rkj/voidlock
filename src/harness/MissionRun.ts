/**
 * Runs one mission with an automated player. Shared by the mission sweep and
 * the campaign runner.
 */
import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import { Logger } from "@src/shared/Logger";
import { CommandType, UnitState } from "@src/shared/types";
import type {
  CampaignNodeType,
  GameState,
  MapGeneratorType,
  MissionType,
  SquadConfig,
} from "@src/shared/types";
import type { MissionTuning } from "@src/shared/campaign_types";
import { calculateSpawnPoints } from "@src/shared/campaign_types";
import { MissionTrace, type TraceData } from "./MissionTrace";
import type { Tactics } from "./overrides";
import { createPlayer } from "./PlanPlayer";
import { DECISION_MS, type PlayerName } from "./TacticalPlayer";

const TICK_MS = 16;
export const DEFAULT_MAX_SIM_MS = 8 * 60 * 1000;

export interface MissionSpec {
  /** Seeds both the map and the engine, as the game does. */
  seed: number;
  /** Overrides the engine seed, for a retried mission on the same map. */
  engineSeed?: number;
  mission: MissionType;
  node: CampaignNodeType;
  size: number;
  depth: number;
  generator: MapGeneratorType;
  baseEnemyCount: number;
  enemyGrowthPerMission: number;
  /** Replace the engine's own opening values (--override mission.*). */
  startingPoints?: number;
  startingThreatLevel?: number;
  /** The difficulty's mission rules, when it sets any. */
  tuning?: MissionTuning;
  /**
   * The campaign node the mission is for. Some missions are known by it, such
   * as the one after the tutorial. A balance node when absent.
   */
  nodeId?: string;
  /** A custom mission: no campaign node at all. */
  custom?: boolean;
  bonusLootCount: number;
  squad: SquadConfig;
  player: PlayerName;
  /** Which rules the tactical player follows (--override player.rules). */
  playerRules?: number;
  tactics?: Tactics;
}

export type MissionResult = "Won" | "Lost" | "Timeout" | "Exception";

export interface MissionOutcomeData extends Partial<TraceData> {
  result: MissionResult;
  simMs: number;
  marines: number;
  /** Dead soldiers; the VIP is not a marine. */
  deadMarines: number;
  firstCasualtyMs?: number | null;
  wipeMs?: number | null;
  extractedMarines: number;
  vipDied: boolean;
  objectivesCompleted: number;
  objectives: number;
  credits: number;
  kills: number;
  commands: number;
  error?: string;
}

export interface MissionRun {
  data: MissionOutcomeData;
  state: GameState | null;
}

export function runMission(
  spec: MissionSpec,
  maxSimMs = DEFAULT_MAX_SIM_MS,
): MissionRun {
  let engineError: unknown;
  const originalError = Logger.error.bind(Logger);
  Logger.error = (message: string, ...args: unknown[]) => {
    engineError = args[0] ?? message;
  };
  let engine: CoreEngine | null = null;
  const trace = new MissionTrace();
  let commands = 0;
  try {
    const map = MapFactory.generate({
      width: spec.size,
      height: spec.size,
      type: spec.generator,
      seed: spec.seed,
      spawnPointCount: calculateSpawnPoints(spec.size),
      bonusLootCount: spec.bonusLootCount,
    });
    engine = new CoreEngine({
      map,
      seed: spec.engineSeed ?? spec.seed,
      squadConfig: structuredClone(spec.squad),
      agentControlEnabled: true,
      missionType: spec.mission,
      nodeType: spec.custom ? undefined : spec.node,
      campaignNodeId: spec.custom ? undefined : (spec.nodeId ?? "balance-node"),
      missionDepth: spec.depth,
      baseEnemyCount: spec.baseEnemyCount,
      enemyGrowthPerMission: spec.enemyGrowthPerMission,
      startingPoints: spec.startingPoints,
      startingThreatLevel: spec.startingThreatLevel,
      tuning: spec.tuning,
    });
    const player = createPlayer(
      spec.player,
      spec.mission,
      spec.playerRules,
      spec.tactics,
    );
    engine.applyCommand({ type: CommandType.START_MISSION });
    trace.observe(engine.getRawState());
    let nextDecision = 0;
    while (
      engine.getRawState().status === "Playing" &&
      engine.getRawState().t < maxSimMs
    ) {
      if (engine.getRawState().t >= nextDecision) {
        nextDecision += DECISION_MS;
        const command =
          spec.player === "tactical"
            ? player.decide(engine.getState(true))
            : null;
        if (command) {
          engine.applyCommand(command);
          commands++;
        }
      }
      engine.update(TICK_MS);
      trace.observe(engine.getRawState());
    }
  } catch (error) {
    engineError = error;
  } finally {
    Logger.error = originalError;
  }

  const state = engine?.getRawState() ?? null;
  let result: MissionResult =
    state?.status === "Won" || state?.status === "Lost"
      ? state.status
      : "Timeout";
  if (engineError !== undefined || !state || state.status === "Error")
    result = "Exception";
  const marines = state?.units.filter((u) => u.archetypeId !== "vip") ?? [];
  const dead = marines.filter((u) => u.state === UnitState.Dead);
  const deathTimes = dead.flatMap((u) =>
    u.diedAt === undefined ? [] : [u.diedAt],
  );
  const data: MissionOutcomeData = {
    result,
    simMs: state?.t ?? 0,
    marines: marines.length,
    deadMarines: dead.length,
    firstCasualtyMs: deathTimes.length ? Math.min(...deathTimes) : null,
    wipeMs:
      marines.length > 0 && deathTimes.length === marines.length
        ? Math.max(...deathTimes)
        : null,
    extractedMarines: marines.filter((u) => u.state === UnitState.Extracted)
      .length,
    vipDied:
      state?.units.some(
        (u) => u.archetypeId === "vip" && u.state === UnitState.Dead,
      ) ?? false,
    objectivesCompleted:
      state?.objectives.filter((o) => o.state === "Completed").length ?? 0,
    objectives: state?.objectives.length ?? 0,
    credits: state?.stats.scrapGained ?? 0,
    kills: state?.stats.aliensKilled ?? 0,
    commands,
    ...trace.data(state),
  };
  if (result === "Exception") {
    data.error =
      engineError instanceof Error ? engineError.message : String(engineError);
  }
  return { data, state };
}
