import { describe, it, expect, beforeEach } from "vitest";
import { CampaignManager } from "@src/renderer/campaign/CampaignManager";
import { MetaManager } from "@src/renderer/campaign/MetaManager";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { MapGeneratorType } from "@src/shared/types";

describe("CampaignManager Advanced Rules (voidlock-a6i8)", () => {
  let manager: CampaignManager;
  let storage: MockStorageProvider;

  beforeEach(() => {
    
    storage = new MockStorageProvider();
    manager = new CampaignManager(storage, new MetaManager(new MockStorageProvider()));
  });

  it("should support custom seed override", () => {
    const customSeed = 99999;
    manager.startNewCampaign(12345, "Standard", { customSeed });
    const state = manager.getState();

    // The campaign seed remains the original, but rules.customSeed is set
    expect(state?.seed).toBe(12345);
    expect(state?.rules.customSeed).toBe(customSeed);
    // Verify nodes were generated with the custom seed (stable check)
    const nodeIds = state?.nodes.map((n) => n.id);

    
    const manager2 = new CampaignManager(new MockStorageProvider(), new MetaManager(new MockStorageProvider()));
    manager2.startNewCampaign(54321, "Standard", { customSeed });
    const state2 = manager2.getState();
    // Same custom seed should produce the same map
    expect(state2?.nodes.map((n) => n.id)).toEqual(nodeIds);
  });

  it("should support map generator override", () => {
    manager.startNewCampaign(12345, "Standard", {
      mapGeneratorType: MapGeneratorType.TreeShip,
    });
    expect(manager.getState()?.rules.mapGeneratorType).toBe(
      MapGeneratorType.TreeShip,
    );
  });

  it("ignores the retired scaling and scarcity settings (voidlock-rii7c)", () => {
    // Fields that CampaignOverrides no longer declares, as an old caller would send them.
    const retired = { allowTacticalPause: true, scaling: 1.5, scarcity: 0.5 };
    manager.startNewCampaign(12345, "Standard", retired);
    const state = manager.getState();
    expect(state?.rules.difficultyScaling).toBeUndefined();
    expect(state?.rules.resourceScarcity).toBeUndefined();
    expect(state?.nodes.every((n) => n.difficulty === 1 + n.rank)).toBe(true);
  });

  it("should support death rule override", () => {
    // Normal preset has "Clone" death rule
    manager.startNewCampaign(12345, "Standard", { deathRule: "Iron" });
    expect(manager.getState()?.rules.deathRule).toBe("Iron");
  });

  it("should support multiple overrides at once", () => {
    manager.startNewCampaign(12345, "Standard", {
      customSeed: 111,
      deathRule: "Simulation",
      mapGeneratorType: MapGeneratorType.Procedural,
      startingScrap: 2000,
      mapGrowthRate: 0.5,
    });

    const rules = manager.getState()?.rules;
    expect(rules?.customSeed).toBe(111);
    expect(rules?.deathRule).toBe("Simulation");
    expect(rules?.mapGeneratorType).toBe(MapGeneratorType.Procedural);
    expect(rules?.startingScrap).toBe(2000);
    expect(rules?.mapGrowthRate).toBe(0.5);
    expect(manager.getState()?.scrap).toBe(2000);
  });

  it("should maintain backward compatibility with legacy arguments (simplified)", () => {
    // startNewCampaign(seed, difficulty, overrides, mapGeneratorType, mapGrowthRate)
    manager.startNewCampaign(
      12345,
      "Standard",
      { allowTacticalPause: false },
      MapGeneratorType.TreeShip,
      0.8,
    );

    const rules = manager.getState()?.rules;
    expect(rules?.allowTacticalPause).toBe(false);
    expect(rules?.mapGeneratorType).toBe(MapGeneratorType.TreeShip);
    expect(rules?.mapGrowthRate).toBe(0.8);
  });
});
