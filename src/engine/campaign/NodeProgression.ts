import type { CampaignNode, CampaignState } from "@src/shared/campaign_types";
import { restoreHealth } from "./SoldierHealth";

/**
 * Moving along the sector map: spending a node, opening the next ones and
 * resting the wounded.
 */
export class NodeProgression {
  /**
   * Marks `node` as spent and opens the nodes it leads to.
   */
  public static advanceNode(state: CampaignState, node: CampaignNode): void {
    node.status = "Cleared";
    state.currentNodeId = node.id;
    state.currentSector = node.rank + 1;

    // All nodes that were Accessible but NOT this one become Skipped
    state.nodes.forEach((n) => {
      if (n.status === "Accessible" && n.id !== node.id) {
        n.status = "Skipped";
      }
    });

    // Unlock connected nodes
    node.connections.forEach((connId: string) => {
      const nextNode = state.nodes.find((n) => n.id === connId);
      if (
        nextNode &&
        (nextNode.status === "Hidden" ||
          nextNode.status === "Revealed" ||
          nextNode.status === "Accessible")
      ) {
        nextNode.status = "Accessible";
      }
    });
  }

  /**
   * Passes one node's worth of time for wounded soldiers.
   */
  public static restWounded(state: CampaignState): void {
    state.roster.forEach((s) => {
      if (s.recoveryTime && s.recoveryTime > 0) {
        s.recoveryTime--;
        if (s.recoveryTime === 0 && s.status === "Wounded") {
          restoreHealth(s);
        }
      }
    });
  }

  /**
   * Advances the campaign without a combat mission.
   */
  public static advanceWithoutMission(
    state: CampaignState,
    nodeId: string,
    scrapGained: number,
    intelGained: number,
  ): void {
    const node = state.nodes.find((n) => n.id === nodeId);
    if (node) {
      NodeProgression.advanceNode(state, node);
    }

    state.scrap += scrapGained;
    state.intel += intelGained;

    NodeProgression.restWounded(state);

    state.history.push({
      nodeId,
      seed: 0,
      result: "Won",
      aliensKilled: 0,
      scrapGained,
      intelGained,
      timeSpent: 0,
      soldierResults: [],
    });
  }
}
