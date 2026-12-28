import type {
  CampaignState,
  MissionReport,
  SoldierMissionResult} from "@src/shared/campaign_types";
import {
  calculateLevel,
  STAT_BOOSTS,
} from "@src/shared/campaign_types";
import { XP_REWARDS } from "@src/engine/config/GameConstants";
import { canStillFieldSoldier } from "./Bankruptcy";
import { NodeProgression } from "./NodeProgression";
import { fullHealth, restoreHealth } from "./SoldierHealth";

/**
 * What a mission report did to the campaign.
 * - `Advanced`: the node is spent and the campaign goes on.
 * - `Retry`: the mission was lost on Simulation; nothing changed.
 * - `Victory` / `Defeat`: the campaign is over.
 * - `Ignored`: the report was not applied (already counted, or the campaign
 *   is over).
 */
export type MissionOutcome =
  | "Advanced"
  | "Retry"
  | "Victory"
  | "Defeat"
  | "Ignored";

/**
 * Handles mission result processing and campaign progression.
 */
export class MissionReconciler {
  /**
   * Reconciles the campaign state with the result of a completed mission.
   * The report is annotated with what the campaign made of it (XP, deaths),
   * so that the debrief shows what the player keeps.
   */
  public static reconcile(
    state: CampaignState,
    report: MissionReport,
  ): MissionOutcome {
    if (state.status !== "Active") return "Ignored";

    const node =
      state.nodes.find((n) => n.id === report.nodeId) ??
      state.nodes.find((n) => n.id === state.currentNodeId);
    // A spent node has already paid out.
    if (!node || node.status === "Cleared" || node.status === "Skipped") {
      return "Ignored";
    }

    const won = report.result === "Won";
    const ironman = state.rules.difficulty === "Ironman";
    const simulation = state.rules.deathRule === "Simulation";

    report.soldierResults?.forEach((res) => {
      if (res.soldierId.startsWith("vip-") && !state.roster.some((s) => s.id === res.soldierId)) {
        res.isVip = true;
      }
    });

    if (!won && !ironman && simulation) {
      MissionReconciler.voidReport(state, report);
      return "Retry";
    }

    // 1. Update node status
    NodeProgression.advanceNode(state, node);

    // 2. Update resources
    state.scrap += report.scrapGained;
    state.intel += report.intelGained;

    // 2.5 Campaign victory or defeat
    const maxRank = Math.max(...state.nodes.map((n) => n.rank));
    const isFinal = node.type === "Boss" || node.rank === maxRank;
    if (won && isFinal) {
      state.status = "Victory";
    } else if (!won && (ironman || isFinal)) {
      state.status = "Defeat";
      const nobodyOut = report.soldierResults?.every(
        (res) => res.isVip || res.extracted === false,
      );
      state.defeatReason = isFinal
        ? "BossFailed"
        : nobodyOut
          ? "SquadLost"
          : "MissionFailed";
    }

    // 3. Update soldiers
    NodeProgression.restWounded(state);
    report.soldierResults?.forEach((res) => {
      // A failed or aborted mission loses everyone who did not get out. A
      // report without extraction data is taken at its word.
      // A VIP is not one of the squad and is left as the mission left them.
      if (!won && res.extracted === false && !res.isVip) res.status = "Dead";
      MissionReconciler.applySoldierResult(state, res, won);
    });

    // 4. Record history
    state.history.push(report);

    // 5. Check for bankruptcy/defeat
    if (
      state.status === "Active" &&
      MissionReconciler.checkBankruptcy(state)
    ) {
      state.status = "Defeat";
      state.defeatReason = "Bankruptcy";
    }

    const status: CampaignState["status"] = state.status;
    return status === "Active" ? "Advanced" : status;
  }

  /** A retried mission earns nothing. */
  private static voidReport(
    state: CampaignState,
    report: MissionReport,
  ): void {
    report.scrapGained = 0;
    report.intelGained = 0;
    report.soldierResults?.forEach((res) => {
      const soldier = state.roster.find((s) => s.id === res.soldierId);
      if (soldier) res.xpBefore = soldier.xp;
      res.xpGained = 0;
      res.promoted = false;
    });
  }

  private static applySoldierResult(
    state: CampaignState,
    res: SoldierMissionResult,
    won: boolean,
  ): void {
    const soldier = state.roster.find((s) => s.id === res.soldierId);
    if (!soldier) return;

    res.xpBefore = soldier.xp;
    const oldLevel = soldier.level;

    // Calculate XP
    if (res.status === "Dead") {
      res.xpGained = 0;
      res.promoted = false;
    } else {
      const missionXp = won
        ? XP_REWARDS.MISSION_WIN
        : XP_REWARDS.MISSION_LOSS;
      const survivalXp =
        res.status === "Healthy" || res.status === "Wounded"
          ? XP_REWARDS.SURVIVAL_BONUS
          : 0;
      const killXp = res.kills * XP_REWARDS.KILL;

      res.xpGained = missionXp + survivalXp + killXp;
    }

    soldier.xp += res.xpGained;
    soldier.kills += res.kills;
    soldier.missions += 1;
    soldier.status = res.status;

    if (soldier.status === "Wounded") {
      soldier.recoveryTime = 1;
      res.recoveryTime = 1;
      soldier.woundCause = "Mission";
      if (res.healthLost !== undefined) {
        soldier.hp = Math.max(1, fullHealth(soldier) - res.healthLost);
      }
    } else if (soldier.status === "Healthy") {
      restoreHealth(soldier);
    } else {
      delete soldier.woundCause;
    }

    if (res.status !== "Dead") {
      const newLevel = calculateLevel(soldier.xp);
      if (newLevel > oldLevel) {
        const levelsGained = newLevel - oldLevel;
        soldier.level = newLevel;
        soldier.maxHp += levelsGained * STAT_BOOSTS.hpPerLevel;
        soldier.hp += levelsGained * STAT_BOOSTS.hpPerLevel;
        soldier.soldierAim += levelsGained * STAT_BOOSTS.aimPerLevel;

        res.promoted = true;
        res.newLevel = newLevel;
      }
    }

    // Handle death rules
    if (soldier.status === "Dead" && state.rules.deathRule === "Simulation") {
      restoreHealth(soldier);
    }
  }

  /**
   * Advances the campaign without a combat mission.
   */
  public static advanceCampaignWithoutMission(
    state: CampaignState,
    nodeId: string,
    scrapGained: number,
    intelGained: number,
  ): void {
    NodeProgression.advanceWithoutMission(
      state,
      nodeId,
      scrapGained,
      intelGained,
    );
  }

  /**
   * Checks if the campaign is in a bankruptcy state.
   */
  public static checkBankruptcy(state: CampaignState): boolean {
    return !canStillFieldSoldier(state);
  }
}
