import { describe, it, expect, vi } from "vitest";
import { CloudSyncService } from "@src/services/CloudSyncService";
import { SaveManager, SyncStatus } from "@src/services/SaveManager";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";

// The optional SDK chunk cannot be loaded (offline, blocked, missing).
vi.mock("firebase/firestore", () => {
  throw new Error("Failed to fetch dynamically imported module");
});
vi.mock("firebase/auth", () => ({}));
vi.mock("@src/services/firebase", () => ({ db: {}, auth: {} }));
vi.mock("@src/services/firebaseConfig", () => ({
  firebaseConfig: {},
  isFirebaseConfigured: true,
}));

const KEY = CAMPAIGN_DEFAULTS.STORAGE_KEY;

describe("Regression: rejected Firebase import (voidlock-h0a0v)", () => {
  it("lets startup finish and local play work", async () => {
    const storage = new MockStorageProvider();
    storage.save(KEY, { seed: 1, saveVersion: 1 });
    const cloud = new CloudSyncService();
    const saves = new SaveManager(storage, cloud);

    // The startup sequence in AppServiceRegistry
    await expect(cloud.initialize()).resolves.toBeUndefined();
    await expect(saves.loadWithSync(KEY)).resolves.toMatchObject({ seed: 1 });

    expect(cloud.isSyncEnabled()).toBe(false);
    expect(saves.getSyncStatus()).toBe(SyncStatus.LOCAL_ONLY);
    saves.save(KEY, { seed: 2, saveVersion: 1 });
    expect(saves.load(KEY)).toMatchObject({ seed: 2 });
  });
});
