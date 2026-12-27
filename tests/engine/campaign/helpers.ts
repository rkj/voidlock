import { CampaignManager } from "@src/engine/campaign/CampaignManager";
import { MetaManager } from "@src/engine/campaign/MetaManager";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import type {
  CampaignNode,
  CampaignState,
  MissionReport,
} from "@src/shared/campaign_types";

export const KEY = CAMPAIGN_DEFAULTS.STORAGE_KEY;

export function createManager(storage = new MockStorageProvider()) {
  const meta = new MetaManager(new MockStorageProvider());
  return { storage, meta, manager: new CampaignManager(storage, meta) };
}

export function newCampaign(difficulty: string) {
  const context = createManager();
  context.manager.startNewCampaign(12345, difficulty);
  return { ...context, state: requireState(context.manager) };
}

export function requireState(manager: CampaignManager): CampaignState {
  const state = manager.getState();
  if (!state) throw new Error("expected a campaign");
  return state;
}

export function firstAccessible(state: CampaignState): CampaignNode {
  const node = state.nodes.find((n) => n.status === "Accessible");
  if (!node) throw new Error("expected an accessible node");
  return node;
}

/** A report in which every roster soldier deployed and ended as `status`. */
export function report(
  state: CampaignState,
  nodeId: string,
  result: "Won" | "Lost",
  status: "Healthy" | "Wounded" | "Dead" = "Healthy",
): MissionReport {
  return {
    nodeId,
    seed: 123,
    result,
    aliensKilled: 7,
    scrapGained: 80,
    intelGained: 5,
    timeSpent: 1000,
    soldierResults: state.roster.map((s) => ({
      soldierId: s.id,
      xpBefore: 0,
      xpGained: 0,
      kills: 1,
      promoted: false,
      status,
    })),
  };
}
