import { describe, it, expect, vi, beforeEach } from "vitest";
import { CloudSyncService } from "@src/services/CloudSyncService";
import { SaveManager } from "@src/services/SaveManager";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import { CampaignManager } from "@src/engine/campaign/CampaignManager";
import { MetaManager } from "@src/engine/campaign/MetaManager";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import type { CampaignState } from "@src/shared/campaign_types";
import { fake, makeCampaign, flush } from "./fakeFirebase";

vi.mock(
  "firebase/firestore",
  async () => (await import("./fakeFirebase")).firestoreModule,
);
vi.mock(
  "firebase/auth",
  async () => (await import("./fakeFirebase")).authModule,
);
vi.mock("@src/services/firebase", () => ({ db: {}, auth: {} }));
vi.mock("@src/services/firebaseConfig", () => ({
  firebaseConfig: {},
  isFirebaseConfigured: true,
}));

const KEY = CAMPAIGN_DEFAULTS.STORAGE_KEY;

describe("Regression: cloud copies reviving or replacing saves (voidlock-f26ce)", () => {
  let storage: MockStorageProvider;
  let cloud: CloudSyncService;
  let saves: SaveManager;

  /** A page reload: same local storage and cloud, fresh services. */
  const reload = () => {
    cloud = new CloudSyncService();
    saves = new SaveManager(storage, cloud);
  };

  beforeEach(() => {
    fake.reset();
    storage = new MockStorageProvider();
    reload();
  });

  const abandon = () => {
    const manager = new CampaignManager(saves, new MetaManager(storage));
    manager.deleteSave();
  };

  it("does not bring an abandoned campaign back", async () => {
    await cloud.initialize();
    saves.save(KEY, makeCampaign());
    await flush();

    abandon();
    await flush();
    expect(fake.docs.size).toBe(0);

    reload();
    await expect(saves.loadWithSync(KEY)).resolves.toBeNull();
  });

  it("retries a failed cloud delete and never restores meanwhile", async () => {
    await cloud.initialize();
    saves.save(KEY, makeCampaign());
    await flush();
    fake.deleteDoc.mockRejectedValueOnce(new Error("offline"));

    abandon();
    await flush();
    expect(fake.docs.size).toBe(1);

    reload();
    await expect(saves.loadWithSync(KEY)).resolves.toBeNull();
    await flush();
    expect(fake.docs.size).toBe(0);
  });

  it("deletes later when abandoned while sync is off", async () => {
    fake.docs.set(fake.docId, { data: makeCampaign() });
    storage.save(KEY, makeCampaign());
    cloud.setEnabled(false);

    abandon();
    await flush();
    expect(fake.deleteDoc).not.toHaveBeenCalled();

    reload();
    await expect(saves.loadWithSync(KEY)).resolves.toBeNull();
    await flush();
    expect(fake.docs.size).toBe(0);
  });

  it("keeps a campaign saved elsewhere after the deletion", async () => {
    cloud.setEnabled(false);
    storage.save(KEY, makeCampaign());
    abandon();
    await flush();
    const newer = makeCampaign({ seed: 2, lastModifiedAt: Date.now() + 1000 });
    fake.docs.set(fake.docId, { data: newer });

    reload();
    await expect(saves.loadWithSync(KEY)).resolves.toMatchObject({ seed: 2 });
    await flush();
    expect(fake.docs.size).toBe(1);
  });

  it("deletes after an upload that was still in flight", async () => {
    await cloud.initialize();
    const write = fake.setDoc.getMockImplementation();
    let release = () => {};
    fake.setDoc.mockImplementationOnce(async (ref, value) => {
      await new Promise<void>((resolve) => (release = resolve));
      await write?.(ref, value);
    });
    saves.save(KEY, makeCampaign());
    await flush();

    saves.remove(KEY);
    release();
    await flush();

    expect(fake.docs.size).toBe(0);
  });

  it("keeps a local save made while the cloud response was pending", async () => {
    await cloud.initialize();
    storage.save(KEY, makeCampaign({ scrap: 1 }));
    let respond = () => {};
    fake.getDoc.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (respond = resolve));
      const data = makeCampaign({ scrap: 2, lastModifiedAt: 2000 });
      return { exists: () => true, data: () => ({ data }) };
    });

    const loading = saves.loadWithSync<CampaignState>(KEY);
    await flush();
    saves.save(KEY, makeCampaign({ scrap: 3, lastModifiedAt: 3000 }));
    respond();

    await expect(loading).resolves.toMatchObject({ scrap: 3 });
    expect(saves.load<CampaignState>(KEY)?.scrap).toBe(3);
  });

  it("never replaces a newer local save with an older cloud copy", async () => {
    storage.save(KEY, makeCampaign({ scrap: 7, lastModifiedAt: 5000 }));
    fake.docs.set(fake.docId, {
      data: makeCampaign({ saveVersion: 40, lastModifiedAt: 1000 }),
    });

    await expect(saves.loadWithSync(KEY)).resolves.toMatchObject({ scrap: 7 });
  });

  it("takes a different campaign by date, not by save count", async () => {
    storage.save(KEY, makeCampaign({ saveVersion: 40 }));
    fake.docs.set(fake.docId, {
      data: makeCampaign({ seed: 2, saveVersion: 2, lastModifiedAt: 9000 }),
    });

    await expect(saves.loadWithSync(KEY)).resolves.toMatchObject({ seed: 2 });
  });

  it("increments saveVersion on every campaign save", () => {
    cloud.setEnabled(false); // Leave no upload running into the next test
    const campaign = makeCampaign();
    saves.save(KEY, campaign);
    saves.save(KEY, campaign);
    expect(saves.load<CampaignState>(KEY)?.saveVersion).toBe(3);
  });

  it("writes the newer pending save after a failed write", async () => {
    await cloud.initialize();
    let fail = () => {};
    fake.setDoc.mockImplementationOnce(async () => {
      await new Promise<void>(
        (_, reject) => (fail = () => reject(new Error("x"))),
      );
    });
    saves.save(KEY, makeCampaign({ scrap: 1 }));
    await flush();
    saves.save(KEY, makeCampaign({ scrap: 2 }));
    fail();
    await flush();

    expect(fake.docs.get(fake.docId)?.data.scrap).toBe(2);
  });
});
