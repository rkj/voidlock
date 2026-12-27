import { describe, it, expect, vi } from "vitest";
import { CampaignManager } from "@src/engine/campaign/CampaignManager";
import { MetaManager } from "@src/engine/campaign/MetaManager";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import type { CampaignState } from "@src/shared/campaign_types";

describe("CampaignManager Sync and Migration", () => {
  it("should perform one-time migration from old storage key and clear it", () => {
    const storage = new MockStorageProvider();
    const metaManager = new MetaManager(storage);

    const mockState: Partial<CampaignState> = {
      seed: 9999,
      currentSector: 2,
      nodes: [],
      roster: [],
      // @ts-ignore
      inventory: {},
      stats: {
        totalMissionsPlayed: 0,
        totalMissionsWon: 0,
        totalCasualties: 0,
        totalScrapEarned: 0,
        totalIntelEarned: 0,
        credits: 0,
      },
    };

    // Save to old key first
    const oldKey = "voidlock_campaign_state";
    storage.save(oldKey, mockState);

    // Verify it is in old key but not new key
    expect(storage.load(oldKey)).toBeDefined();
    expect(storage.load(CAMPAIGN_DEFAULTS.STORAGE_KEY)).toBeNull();

    // Instantiate CampaignManager (which triggers load() and migration)
    const manager = new CampaignManager(storage, metaManager);

    // Verify state was loaded
    expect(manager.getState()).toBeDefined();
    expect(manager.getState()?.seed).toBe(9999);

    // Loading writes nothing (voidlock-brxdd)
    expect(storage.load(oldKey)).not.toBeNull();
    expect(storage.load(CAMPAIGN_DEFAULTS.STORAGE_KEY)).toBeNull();

    // The next real save moves the campaign to the new key
    manager.renameSoldier(manager.getState()!.roster[0].id, "Moss");
    expect(storage.load(oldKey)).toBeNull();
    expect(storage.load(CAMPAIGN_DEFAULTS.STORAGE_KEY)).toBeDefined();
  });

  it("should support loadWithSync when storage provider has loadWithSync method", async () => {
    const storage = new MockStorageProvider();
    const metaManager = new MetaManager(storage);

    const mockState: Partial<CampaignState> = {
      seed: 1111,
      currentSector: 3,
      nodes: [],
      roster: [],
      // @ts-ignore
      inventory: {},
      stats: {
        totalMissionsPlayed: 0,
        totalMissionsWon: 0,
        totalCasualties: 0,
        totalScrapEarned: 0,
        totalIntelEarned: 0,
        credits: 0,
      },
    };

    // Mock loadWithSync on storage provider
    // @ts-ignore
    storage.loadWithSync = vi.fn().mockResolvedValue(mockState);

    const manager = new CampaignManager(storage, metaManager);

    const success = await manager.loadWithSync();

    expect(success).toBe(true);
    // @ts-ignore
    expect(storage.loadWithSync).toHaveBeenCalledWith(CAMPAIGN_DEFAULTS.STORAGE_KEY);
    expect(manager.getState()).toBeDefined();
    expect(manager.getState()?.seed).toBe(1111);
  });
});
