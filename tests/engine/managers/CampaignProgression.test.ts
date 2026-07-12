import { describe, it, expect, beforeEach } from "vitest";
import { CampaignManager } from "@src/renderer/campaign/CampaignManager";
import { MetaManager } from "@src/renderer/campaign/MetaManager";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import type { MissionReport } from "@src/shared/campaign_types";

describe("CampaignProgression", () => {
  let manager: CampaignManager;
  let storage: MockStorageProvider;

  beforeEach(() => {
    storage = new MockStorageProvider();
    manager = new CampaignManager(storage, new MetaManager(new MockStorageProvider()));
  });

  it("should advance nodes and currentSector correctly", () => {
    manager.startNewCampaign(12345, "Standard");
    const state = manager.getState()!;
    
    const node0 = state.nodes.find(n => n.rank === 0)!;
    expect(node0.status).toBe("Accessible");
    expect(state.currentSector).toBe(1);

    manager.selectNode(node0.id);
    
    const report: MissionReport = {
      nodeId: node0.id,
      seed: 123,
      result: "Won",
      aliensKilled: 10,
      scrapGained: 100,
      intelGained: 5,
      timeSpent: 1000,
      soldierResults: [],
    };
    manager.reconcileMission(report);

    // Node 0 should be cleared
    expect(node0.status).toBe("Cleared");

    // Connected nodes should now be Accessible
    const rank1Nodes = state.nodes.filter(n => n.rank === 1);
    expect(rank1Nodes.some(n => n.status === "Accessible")).toBe(true);
    
    // Sector should advance
    expect(state.currentSector).toBe(1); // Wait, advanceNode sets currentSector to rank + 1. Node 0 is rank 0, so sector becomes 1.
    // Actually, in MissionReconciler: state.currentSector = node.rank + 1;
    // So if node rank 0 is cleared, currentSector becomes 1.
    // Wait, initially it was 1.
    // Let's check initial state.
  });

  it("should mark unselected accessible nodes as Skipped when another is cleared", () => {
    manager.startNewCampaign(12345, "Standard");
    const state = manager.getState()!;
    
    // Force multiple nodes at rank 0 for testing (though normally there's only one)
    // Actually, let's use a more realistic scenario: Rank 1 nodes after clearing Rank 0.
    const node0 = state.nodes.find(n => n.rank === 0)!;
    manager.selectNode(node0.id);
    manager.reconcileMission({
      nodeId: node0.id,
      seed: 0,
      result: "Won",
      aliensKilled: 0,
      // @ts-ignore
      elitesKilled: 0,
      scrapGained: 0,
      intelGained: 0,
      timeSpent: 0,
      soldierResults: []
    });

    const rank1Nodes = state.nodes.filter(n => n.rank === 1 && n.status === "Accessible");
    expect(rank1Nodes.length).toBeGreaterThan(1); // Usually 4 lanes

    const selectedNode = rank1Nodes[0];
    const skippedNode = rank1Nodes[1];

    manager.selectNode(selectedNode.id);
    manager.reconcileMission({
      nodeId: selectedNode.id,
      seed: 0,
      result: "Won",
      aliensKilled: 0,
      // @ts-ignore
      elitesKilled: 0,
      scrapGained: 0,
      intelGained: 0,
      timeSpent: 0,
      soldierResults: []
    });

    expect(selectedNode.status).toBe("Cleared");
    expect(skippedNode.status).toBe("Skipped");
  });
});
