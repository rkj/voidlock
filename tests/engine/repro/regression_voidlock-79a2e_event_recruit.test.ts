import { describe, it, expect, beforeEach } from "vitest";
import { CampaignManager } from "@src/engine/campaign/CampaignManager";
import { MetaManager } from "@src/engine/campaign/MetaManager";
import { EventManager } from "@src/engine/campaign/EventManager";
import { RosterManager } from "@src/engine/campaign/RosterManager";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import { PRNG } from "@src/shared/PRNG";
import type { CampaignState, EventChoice } from "@src/shared/campaign_types";

const RECRUIT_CHOICE: EventChoice = {
  label: "Recruit Choice",
  reward: { recruit: true },
};

describe("regression voidlock-79a2e: event recruit cap/unlocks/id collisions", () => {
  let manager: CampaignManager;
  let eventManager: EventManager;
  let state: CampaignState;

  function eventNodeId(): string {
    const node = state.nodes.find((n) => n.type === "Event");
    expect(node).toBeDefined();
    node!.status = "Accessible";
    return node!.id;
  }

  beforeEach(() => {
    manager = new CampaignManager(
      new MockStorageProvider(),
      new MetaManager(new MockStorageProvider()),
    );
    manager.startNewCampaign(12345, "Simulation");
    const s = manager.getState();
    expect(s).toBeDefined();
    state = s!;
    eventManager = new EventManager();
  });

  it("does not exceed MAX_ROSTER_SIZE via event recruits", () => {
    const prng = new PRNG(7);
    while (state.roster.length < CAMPAIGN_DEFAULTS.MAX_ROSTER_SIZE) {
      RosterManager.addSoldier(state, "assault", prng);
    }

    const result = eventManager.applyEventChoice({
      state,
      nodeId: eventNodeId(),
      choice: RECRUIT_CHOICE,
      prng,
    });

    expect(state.roster.length).toBe(CAMPAIGN_DEFAULTS.MAX_ROSTER_SIZE);
    expect(result.text).toContain("roster is full");
  });

  it("only recruits from unlocked archetypes", () => {
    state.unlockedArchetypes = ["scout"];
    const prng = new PRNG(99);

    for (let i = 0; i < 5; i++) {
      eventManager.applyEventChoice({
        state,
        nodeId: eventNodeId(),
        choice: RECRUIT_CHOICE,
        prng,
      });
    }

    const recruits = state.roster.slice(-5);
    expect(recruits).toHaveLength(5);
    for (const recruit of recruits) {
      expect(recruit.archetypeId).toBe("scout");
    }
  });

  it("generates namespaced recruit ids that never collide with roster ids", () => {
    const prng = new PRNG(3);
    const initialIds = state.roster.map((s) => s.id);
    // Initial roster uses soldier_<i> ids.
    expect(initialIds.every((id) => id.startsWith("soldier_"))).toBe(true);

    while (state.roster.length < CAMPAIGN_DEFAULTS.MAX_ROSTER_SIZE) {
      const soldier = RosterManager.addSoldier(state, "assault", prng);
      expect(soldier.id).toMatch(/^recruit_\d+$/);
    }

    const allIds = state.roster.map((s) => s.id);
    expect(new Set(allIds).size).toBe(allIds.length);
  });

  it("recruitSoldier still enforces the roster cap", () => {
    const prng = new PRNG(11);
    state.scrap = 100000;
    while (state.roster.length < CAMPAIGN_DEFAULTS.MAX_ROSTER_SIZE) {
      RosterManager.recruitSoldier(state, "assault", prng);
    }
    expect(() => RosterManager.recruitSoldier(state, "assault", prng)).toThrow(
      "Roster is full",
    );
  });
});
