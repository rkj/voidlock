import { describe, it, expect, beforeEach, vi } from "vitest";
import { CampaignManager } from "@src/engine/campaign/CampaignManager";

describe("CampaignManager.spendScrap Hardening (Finding 7.2)", () => {
  let manager: CampaignManager;
  let mockStorage: any;
  let mockMeta: any;

  beforeEach(() => {
    const mockState = {
      scrap: 100,
      roster: [],
      history: [],
      inventory: {},
      unlockedArchetypes: ["assault"],
      currentSector: 0,
      seed: 123,
      nodes: [],
    };
    
    mockStorage = {
      load: vi.fn().mockReturnValue(mockState),
      save: vi.fn(),
    };
    
    mockMeta = {
      addKills: vi.fn(),
      addMission: vi.fn(),
      getStats: vi.fn(),
    };

    manager = new CampaignManager(mockStorage, mockMeta);
  });

  it("should throw for NaN amount", () => {
    expect(() => manager.spendScrap(NaN)).toThrow(/Invalid scrap amount/);
  });

  it("should throw for negative amount", () => {
    expect(() => manager.spendScrap(-50)).toThrow(/Invalid scrap amount/);
  });

  it("should throw for insufficient scrap", () => {
    expect(() => manager.spendScrap(150)).toThrow(/Insufficient scrap/);
  });

  it("should deduct scrap for valid amount", () => {
    manager.spendScrap(40);
    expect(manager.getState()?.scrap).toBe(60);
    expect(mockStorage.save).toHaveBeenCalled();
  });
});
