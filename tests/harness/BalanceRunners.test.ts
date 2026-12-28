import { describe, it, expect } from "vitest";
import { playCampaign, spend } from "@src/harness/CampaignRunner";
import { CampaignManager } from "@src/engine/campaign/CampaignManager";
import { MetaManager } from "@src/engine/campaign/MetaManager";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { runSweep, sweepCases, DEFAULT_SWEEP } from "@src/harness/MissionSweep";
import { MissionType } from "@src/shared/types";

describe("balance runners (voidlock-s803n)", () => {
  const cases = sweepCases({
    ...DEFAULT_SWEEP,
    seeds: 1,
    difficulties: ["Standard"],
    stages: ["opening"],
    missions: [MissionType.DestroyHive],
  });

  it("pairs the two players on the same seed", () => {
    expect(cases.map((c) => c.player)).toEqual(["autonomous", "tactical"]);
    expect(cases[0].seed).toBe(cases[1].seed);
  });

  it("gives the same numbers on a second run", () => {
    const first = runSweep(cases);
    expect(first.every((r) => r.result === "Won" || r.result === "Lost")).toBe(
      true,
    );
    expect(runSweep(cases)).toEqual(first);
  }, 60000);

  it("buys no supplies where the ready room sells nothing", () => {
    const storage = new MockStorageProvider();
    const manager = new CampaignManager(storage, new MetaManager(storage));
    manager.startNewCampaign({ seed: 7, difficulty: "Ironman" });
    expect(manager.getState()?.rules.economyMode).toBe("Limited");
    expect(spend(manager, {}, false).supplies).toBe(0);
    expect(spend(manager, {}).supplies).toBeGreaterThan(0);
  });

  it("plays a campaign to its end", () => {
    const campaign = playCampaign({
      difficulty: "Ironman",
      player: "tactical",
      seed: 3,
    });
    expect(campaign.nodes.length).toBeGreaterThan(0);
    expect(campaign.cause === "none").toBe(campaign.result === "Victory");
  }, 120000);
});
