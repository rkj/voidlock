import { describe, it, expect, beforeEach } from "vitest";
import { CampaignManager } from "@src/renderer/campaign/CampaignManager";
import { MetaManager } from "@src/renderer/campaign/MetaManager";
import { MissionReport } from "@src/shared/campaign_types";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";

describe("Campaign Victory Trigger (voidlock-iq1b)", () => {
  let manager: CampaignManager;
  let storage: MockStorageProvider;

  beforeEach(() => {
    
    storage = new MockStorageProvider();
    manager = new CampaignManager(storage, new MetaManager(new MockStorageProvider()));
  });

  it("should set campaign status to 'Victory' when a Boss node mission is won", () => {
    manager.startNewCampaign(12345, "Standard");
    const state = manager.getState()!;

    // Find a boss node
    const bossNode = state.nodes.find((n) => n.type === "Boss");
    expect(bossNode).toBeDefined();

    // Must set currentNodeId for reconcileMission to proceed
    state.currentNodeId = bossNode!.id;

    const report: MissionReport = {
      nodeId: bossNode!.id,
      seed: 123,
      result: "Won",
      aliensKilled: 50,
      scrapGained: 500,
      intelGained: 20,
      timeSpent: 5000,
      soldierResults: [],
    };

    manager.reconcileMission(report);

    expect(state.status).toBe("Victory");

    // Verify it's saved
    const savedState = storage.load<any>(CAMPAIGN_DEFAULTS.STORAGE_KEY);
    expect(savedState.status).toBe("Victory");
  });

  it("should NOT set campaign status to 'Victory' when a non-Boss node mission is won", () => {
    manager.startNewCampaign(12345, "Standard");
    const state = manager.getState()!;

    // Find a non-boss, non-last-rank Combat node
    const maxRank = Math.max(...state.nodes.map((n) => n.rank));
    const combatNode = state.nodes.find((n) => n.type === "Combat" && n.rank < maxRank);
    expect(combatNode).toBeDefined();

    state.currentNodeId = combatNode!.id;

    const report: MissionReport = {
      nodeId: combatNode!.id,
      seed: 123,
      result: "Won",
      aliensKilled: 10,
      scrapGained: 100,
      intelGained: 5,
      timeSpent: 1000,
      soldierResults: [],
    };

    manager.reconcileMission(report);

    expect(state.status).toBe("Active");
  });

  it("should NOT set campaign status to 'Victory' when a Boss node mission is LOST", () => {
    manager.startNewCampaign(12345, "Standard");
    const state = manager.getState()!;

    // Find a boss node
    const bossNode = state.nodes.find((n) => n.type === "Boss");
    expect(bossNode).toBeDefined();

    state.currentNodeId = bossNode!.id;

    const report: MissionReport = {
      nodeId: bossNode!.id,
      seed: 123,
      result: "Lost",
      aliensKilled: 5,
      scrapGained: 0,
      intelGained: 0,
      timeSpent: 5000,
      soldierResults: [],
    };

    manager.reconcileMission(report);

    expect(state.status).not.toBe("Victory");
  });
});
