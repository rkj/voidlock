import { describe, it, expect } from "vitest";
import { CampaignEvents } from "@src/content/CampaignEvents";
import { PRNG } from "@src/shared/PRNG";
import type { CampaignState } from "@src/shared/campaign_types";
import { firstAccessible, newCampaign, report } from "./helpers";

/** Plays the first node so that the squad ends as `status`, then sets credits. */
function afterMission(
  difficulty: string,
  scrap: number,
  prepare: (state: CampaignState) => void,
) {
  const context = newCampaign(difficulty);
  const { manager, state } = context;
  const node = firstAccessible(state);
  manager.selectNode(node.id);
  prepare(state);
  // Nothing but combat ahead, so there is no free way to rest.
  state.nodes.forEach((n) => {
    if (n.rank > 0 && n.type !== "Boss") n.type = "Combat";
  });
  state.scrap = scrap;
  const result = report(state, node.id, "Won");
  result.scrapGained = 0;
  result.soldierResults = [];
  manager.processMissionResult(result);
  return context;
}

const everyone =
  (status: "Wounded" | "Dead") =>
  (state: CampaignState): void => {
    state.roster.forEach((s) => {
      s.status = status;
      s.recoveryTime = status === "Wounded" ? 2 : 0;
    });
  };

/** Fills the roster to 12 entries, all dead. */
function twelveDead(state: CampaignState): void {
  while (state.roster.length < 12) {
    state.roster.push({
      ...structuredClone(state.roster[0]),
      id: `extra_${state.roster.length}`,
    });
  }
  everyone("Dead")(state);
}

describe("voidlock-rvuus [A48]: bankrupt only with no way to field a soldier", () => {
  it.each([
    ["all wounded, 50 credits to heal", "Clone", 50, "Wounded", "Active"],
    ["all wounded, 49 credits", "Clone", 49, "Wounded", "Defeat"],
    ["all dead, 100 credits to recruit", "Standard", 100, "Dead", "Active"],
    ["all dead, 99 credits", "Standard", 99, "Dead", "Defeat"],
  ] as const)("%s", (_name, difficulty, scrap, squad, status) => {
    const { state } = afterMission(difficulty, scrap, everyone(squad));

    expect(state.status).toBe(status);
  });

  it.each(["Clone", "Standard"])(
    "%s: twelve dead soldiers do not fill the roster",
    (difficulty) => {
      const { manager, state } = afterMission(difficulty, 150, twelveDead);

      expect(state.status).toBe("Active");
      expect(manager.hasRosterSpace()).toBe(true);
      expect(manager.recruitSoldier("assault")).not.toBeNull();
    },
  );

  it("keeps twelve living soldiers as the limit, for revival too", () => {
    const { manager, state } = newCampaign("Clone");
    while (state.roster.length < 13) {
      state.roster.push({
        ...structuredClone(state.roster[0]),
        id: `extra_${state.roster.length}`,
      });
    }
    state.roster[0].status = "Dead";

    expect(manager.hasRosterSpace()).toBe(false);
    expect(manager.reviveSoldier(state.roster[0].id)).toBe(false);
  });

  it("stays active while a shop on the route lets the wounded recover", () => {
    const { manager, state } = newCampaign("Clone");
    const node = firstAccessible(state);
    manager.selectNode(node.id);
    everyone("Wounded")(state);
    state.scrap = 0;
    state.nodes.forEach((n) => {
      if (n.rank > 0 && n.type !== "Boss") n.type = "Shop";
    });
    const result = report(state, node.id, "Won");
    result.scrapGained = 0;
    result.soldierResults = [];

    manager.processMissionResult(result);
    expect(state.status).toBe("Active");

    manager.advanceCampaignWithoutMission(firstAccessible(state).id, 0, 0);
    expect(state.status).toBe("Active");
    expect(state.roster.some((s) => s.status === "Healthy")).toBe(true);
  });

  it("counts an event that will deliver a recruit", () => {
    // A map seed that draws the distress beacon and no ambush.
    let seed = 0;
    for (;;) {
      const prng = new PRNG(seed);
      const event =
        CampaignEvents[Math.floor(prng.next() * CampaignEvents.length)];
      if (event.id === "distress_signal" && prng.next() >= 0.3) break;
      seed++;
    }
    const { manager, state } = newCampaign("Standard");
    const node = firstAccessible(state);
    manager.selectNode(node.id);
    everyone("Dead")(state);
    state.scrap = 0;
    state.nodes.forEach((n) => {
      if (n.rank === 1) {
        n.type = "Event";
        n.mapSeed = seed;
      }
    });
    const result = report(state, node.id, "Won");
    result.scrapGained = 0;
    result.soldierResults = [];

    manager.processMissionResult(result);

    expect(state.status).toBe("Active");
  });

  it("ends when an event leaves nobody to field and no way back", () => {
    const { manager, state } = newCampaign("Clone");
    const node = firstAccessible(state);
    node.type = "Event";
    state.nodes.forEach((n) => {
      if (n.rank > 0 && n.type !== "Boss") n.type = "Combat";
    });
    everyone("Wounded")(state);
    state.scrap = 0;

    manager.applyEventChoice(node.id, { label: "Walk on" }, new PRNG(1));

    expect(state.status).toBe("Defeat");
  });

  it("refuses a purchase that would leave no way to field a soldier", () => {
    const { manager, state } = newCampaign("Clone");
    everyone("Wounded")(state);
    state.nodes.forEach((n) => {
      if (n.type !== "Boss") n.type = "Combat";
    });
    state.scrap = 60;

    expect(manager.canSpend(20)).toBe(false);
    expect(() => manager.spendScrap(20)).toThrow("field a soldier");
    expect(state.scrap).toBe(60);
    expect(manager.canSpend(10)).toBe(true);
    manager.spendScrap(10);
    expect(state.scrap).toBe(50);
  });

  it("keeps a boss victory even when nobody survived it", () => {
    const { manager, state } = newCampaign("Standard");
    const boss = state.nodes.find((n) => n.type === "Boss");
    if (!boss) throw new Error("expected a boss");
    boss.status = "Accessible";
    manager.selectNode(boss.id);
    state.scrap = 0;
    const result = report(state, boss.id, "Won", "Dead");
    result.scrapGained = 0;

    manager.processMissionResult(result);

    expect(state.status).toBe("Victory");
  });
});
