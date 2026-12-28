/**
 * An ended campaign says why it ended, and a VIP nobody reached is not
 * written down as dead.
 */
import { describe, expect, it } from "vitest";
import { createManager, firstAccessible, newCampaign, report } from "../campaign/helpers";

function play(difficulty: string, extracted: number) {
  const context = newCampaign(difficulty);
  const { manager, state } = context;
  const node = firstAccessible(state);
  manager.selectNode(node.id);
  const result = report(state, node.id, "Lost");
  result.soldierResults.forEach((res, i) => {
    res.extracted = i < extracted;
    res.status = i < extracted ? "Healthy" : "Dead";
  });
  result.soldierResults.push({
    soldierId: "vip-1",
    name: "VIP",
    xpBefore: 0,
    xpGained: 0,
    kills: 0,
    promoted: false,
    status: "Wounded",
    extracted: false,
  });
  manager.processMissionResult(result);
  return { ...context, result, vip: result.soldierResults[result.soldierResults.length - 1] };
}

describe("voidlock-tf18x: why the campaign ended", () => {
  it.each([
    ["Ironman", 0, "SquadLost"],
    ["Ironman", 1, "MissionFailed"],
  ])("%s with %i out: %s", (difficulty, extracted, reason) => {
    const { state, storage } = play(difficulty, extracted);

    expect([state.status, state.defeatReason]).toEqual(["Defeat", reason]);
    expect(createManager(storage).manager.getState()?.defeatReason).toBe(reason);
  });

  it("says bankruptcy when the loss leaves nobody to field", () => {
    const context = newCampaign("Standard");
    const { manager, state } = context;
    const node = firstAccessible(state);
    manager.selectNode(node.id);
    state.scrap = 0;
    state.nodes.forEach((n) => {
      if (n.rank > 0 && n.type !== "Boss") n.type = "Combat";
    });
    const result = report(state, node.id, "Lost", "Dead");
    result.scrapGained = 0;
    manager.processMissionResult(result);

    expect([state.status, state.defeatReason]).toEqual(["Defeat", "Bankruptcy"]);
  });

  it("leaves the VIP who was not reached as they were, and marks them", () => {
    const { vip } = play("Ironman", 1);

    expect([vip.isVip, vip.status, vip.xpGained]).toEqual([true, "Wounded", 0]);
  });
});
