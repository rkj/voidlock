import { describe, it, expect } from "vitest";
import { PRNG } from "@src/shared/PRNG";
import { firstAccessible, newCampaign, report } from "./helpers";

describe("voidlock-hogg8 [A45]: a node pays out once", () => {
  it("ignores the same mission report delivered twice", () => {
    const { manager, meta, state } = newCampaign("Clone");
    const node = firstAccessible(state);
    manager.selectNode(node.id);
    const won = report(state, node.id, "Won");
    manager.processMissionResult(won);
    const after = structuredClone(state);
    const stats = meta.getStats();
    const annotated = structuredClone(won);

    expect(manager.processMissionResult(won)).toBe("Ignored");

    expect(manager.getState()).toEqual(after);
    expect(meta.getStats()).toEqual(stats);
    expect(won).toEqual(annotated);
    expect(state.history).toHaveLength(1);
  });

  it("ignores a report for a node the campaign does not have", () => {
    const { manager, state } = newCampaign("Clone");
    const before = structuredClone(state);

    manager.processMissionResult(report(state, "node-99-9", "Won"));

    expect(state.scrap).toBe(before.scrap);
    expect(state.history).toHaveLength(0);
  });

  it("refuses to select or launch a cleared or inaccessible node", () => {
    const { manager, state } = newCampaign("Clone");
    const node = firstAccessible(state);
    const hidden = state.nodes.find((n) => n.status === "Hidden");
    if (!hidden) throw new Error("expected a hidden node");

    expect(manager.canEnterNode(node.id)).toBe(true);
    expect(manager.canEnterNode(hidden.id)).toBe(false);
    expect(manager.selectNode(hidden.id)).toBe(false);
    expect(manager.selectNode("nowhere")).toBe(false);
    expect(manager.selectNode(node.id)).toBe(true);

    manager.processMissionResult(report(state, node.id, "Won"));

    expect(manager.canEnterNode(node.id)).toBe(false);
    expect(manager.selectNode(node.id)).toBe(false);
  });

  it("does not pay a shop or event node twice", () => {
    const { manager, state } = newCampaign("Clone");
    const node = firstAccessible(state);
    node.type = "Shop";

    expect(manager.advanceCampaignWithoutMission(node.id, 100, 0)).toBe(true);
    expect(manager.advanceCampaignWithoutMission(node.id, 100, 0)).toBe(false);
    const outcome = manager.applyEventChoice(
      node.id,
      { label: "Free money", reward: { scrap: 50 } },
      new PRNG(1),
    );

    expect(outcome.applied).toBe(false);
    expect(state.scrap).toBe(700);
    expect(state.history).toHaveLength(1);
  });
});
