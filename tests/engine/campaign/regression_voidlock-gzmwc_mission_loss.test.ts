import { describe, it, expect } from "vitest";
import { firstAccessible, newCampaign, report } from "./helpers";

describe("voidlock-gzmwc [A44]: what a lost mission does", () => {
  it("Simulation keeps the node and seed for a retry and earns nothing", () => {
    const { manager, meta, state } = newCampaign("Simulation");
    const node = firstAccessible(state);
    manager.selectNode(node.id);
    const seed = node.mapSeed;
    const before = structuredClone(state);
    const statsBefore = meta.getStats();
    const lost = report(state, node.id, "Lost", "Dead");

    manager.processMissionResult(lost);

    expect(manager.getState()).toEqual(before);
    expect(meta.getStats()).toEqual(statsBefore);
    expect(node.status).toBe("Accessible");
    expect(node.mapSeed).toBe(seed);
    // The debrief shows what the player keeps.
    expect(lost.scrapGained).toBe(0);
    expect(lost.intelGained).toBe(0);
    expect(lost.soldierResults.every((r) => r.xpGained === 0)).toBe(true);
  });

  it("Simulation retry after a loss can then be won", () => {
    const { manager, state } = newCampaign("Simulation");
    const node = firstAccessible(state);
    manager.selectNode(node.id);
    manager.processMissionResult(report(state, node.id, "Lost", "Dead"));

    manager.processMissionResult(report(state, node.id, "Won"));

    expect(node.status).toBe("Cleared");
    expect(state.history).toHaveLength(1);
    expect(state.scrap).toBe(1080);
  });

  it.each(["Clone", "Standard"])(
    "%s spends the node, advances and wipes the squad",
    (difficulty) => {
      const { manager, state } = newCampaign(difficulty);
      const node = firstAccessible(state);
      manager.selectNode(node.id);
      // The mission was failed with the squad still standing.
      const lost = report(state, node.id, "Lost", "Healthy");

      manager.processMissionResult(lost);

      expect(node.status).toBe("Cleared");
      expect(state.history).toHaveLength(1);
      expect(state.nodes.some((n) => n.status === "Accessible")).toBe(true);
      expect(state.roster.map((s) => s.status)).toEqual([
        "Dead",
        "Dead",
        "Dead",
        "Dead",
      ]);
      expect(lost.soldierResults.every((r) => r.status === "Dead")).toBe(true);
      expect(state.roster.every((s) => s.xp === 0)).toBe(true);
      expect(state.status).toBe("Active");
    },
  );

  it.each([
    ["Clone", "Defeat"],
    ["Standard", "Defeat"],
    ["Ironman", "Defeat"],
    ["Simulation", "Active"],
  ])("a lost boss node on %s leaves the campaign %s", (difficulty, status) => {
    const { manager, state } = newCampaign(difficulty);
    const boss = state.nodes.find((n) => n.type === "Boss");
    if (!boss) throw new Error("expected a boss");
    boss.status = "Accessible";
    manager.selectNode(boss.id);

    manager.processMissionResult(report(state, boss.id, "Lost", "Healthy"));

    expect(state.status).toBe(status);
  });

  it("Ironman ends on any loss and cannot be resumed", () => {
    const { manager, storage, state } = newCampaign("Ironman");
    const node = firstAccessible(state);
    manager.selectNode(node.id);
    state.scrap = 1000;

    manager.processMissionResult(report(state, node.id, "Lost", "Healthy"));

    expect(state.status).toBe("Defeat");
    const next = state.nodes.find((n) => n.status === "Accessible");
    expect(next && manager.selectNode(next.id)).toBeFalsy();
    expect(manager.recruitSoldier("assault")).toBeNull();
    expect(manager.reviveSoldier(state.roster[0].id)).toBe(false);
    expect(manager.load()).toBe(true);
    expect(manager.getState()?.status).toBe("Defeat");
    expect(storage.load("voidlock_campaign_v1")).not.toBeNull();
  });
});
