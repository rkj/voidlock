import { describe, it, expect } from "vitest";
import { XP_REWARDS } from "@src/engine/config/GameConstants";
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
    "%s keeps the soldiers who extracted and loses the ones left behind",
    (difficulty) => {
      const { manager, state } = newCampaign(difficulty);
      const node = firstAccessible(state);
      manager.selectNode(node.id);
      const equipment = structuredClone(state.roster.map((s) => s.equipment));
      // Two soldiers got out, two were still on the map when it was lost.
      const lost = report(state, node.id, "Lost", "Healthy");
      lost.soldierResults.forEach((r, i) => (r.extracted = i < 2));
      lost.soldierResults[1].status = "Wounded";

      manager.processMissionResult(lost);

      const statuses = ["Healthy", "Wounded", "Dead", "Dead"];
      expect(state.roster.map((s) => s.status)).toEqual(statuses);
      expect(lost.soldierResults.map((r) => r.status)).toEqual(statuses);
      const xp =
        XP_REWARDS.MISSION_LOSS + XP_REWARDS.SURVIVAL_BONUS + XP_REWARDS.KILL;
      expect(state.roster.map((s) => s.xp)).toEqual([xp, xp, 0, 0]);
      expect(state.roster.map((s) => s.equipment)).toEqual(equipment);
      expect(node.status).toBe("Cleared");
      expect(state.history).toHaveLength(1);
      expect(state.nodes.some((n) => n.status === "Accessible")).toBe(true);
      expect(state.status).toBe("Active");
    },
  );

  it.each([
    ["Clone", true],
    ["Standard", false],
  ])(
    "%s: a loss with nobody extracted wipes the squad (revivable: %s)",
    (difficulty, revivable) => {
      const { manager, state } = newCampaign(difficulty);
      const node = firstAccessible(state);
      manager.selectNode(node.id);
      const lost = report(state, node.id, "Lost", "Healthy");
      lost.soldierResults.forEach((r) => (r.extracted = false));

      manager.processMissionResult(lost);

      expect(state.roster.every((s) => s.status === "Dead")).toBe(true);
      expect(state.roster.every((s) => s.xp === 0)).toBe(true);
      expect(state.status).toBe("Active");
      expect(manager.reviveSoldier(state.roster[0].id)).toBe(revivable);
    },
  );

  it("takes a report without extraction data at its word", () => {
    const { manager, state } = newCampaign("Standard");
    const node = firstAccessible(state);
    manager.selectNode(node.id);
    const lost = report(state, node.id, "Lost", "Healthy");
    lost.soldierResults[0].status = "Dead";

    manager.processMissionResult(lost);

    expect(state.roster.map((s) => s.status)).toEqual([
      "Dead",
      "Healthy",
      "Healthy",
      "Healthy",
    ]);
  });

  it("remembers who extracted after the campaign is reloaded", () => {
    const { manager, state } = newCampaign("Clone");
    const node = firstAccessible(state);
    manager.selectNode(node.id);
    const lost = report(state, node.id, "Lost", "Healthy");
    lost.soldierResults.forEach((r, i) => (r.extracted = i === 0));
    manager.processMissionResult(lost);

    expect(manager.load()).toBe(true);

    expect(
      manager.getState()?.history[0].soldierResults.map((r) => r.extracted),
    ).toEqual([true, false, false, false]);
  });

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
