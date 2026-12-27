/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CampaignManager } from "@src/engine/campaign/CampaignManager";
import { MetaManager } from "@src/engine/campaign/MetaManager";
import { LocalStorageProvider } from "@src/engine/persistence/LocalStorageProvider";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";
import type { StorageProvider } from "@src/engine/persistence/StorageProvider";
import { CloudSyncService } from "@src/services/CloudSyncService";
import { SaveManager } from "@src/services/SaveManager";
import { KEY, newCampaign } from "./helpers";

const cloud = vi.hoisted(() => ({ copy: null as unknown }));

vi.mock("@src/services/CloudSyncService", () => ({
  CloudSyncService: class {
    isSyncEnabled = () => false;
    saveCampaign = async () => false;
    loadCampaign = async () => cloud.copy;
    deleteCampaign = async () => undefined;
  },
}));

const LEGACY_KEY = "voidlock_campaign_state";
const BROKEN = '{"version":"1.0.0","seed":7,"nod';

const providers: [string, () => StorageProvider][] = [
  ["LocalStorageProvider", () => new LocalStorageProvider()],
  [
    "SaveManager",
    () => new SaveManager(new LocalStorageProvider(), new CloudSyncService()),
  ],
];

function open(storage: StorageProvider) {
  return new CampaignManager(
    storage,
    new MetaManager(new MockStorageProvider()),
  );
}

/** Stored values of the copies set aside from `key`. */
function setAside(key: string): (string | null)[] {
  return Object.keys(localStorage)
    .filter((k) => k.startsWith(`${key}.unreadable-`))
    .map((k) => localStorage.getItem(k));
}

describe("voidlock-xeo4h: a save that cannot be parsed", () => {
  beforeEach(() => {
    localStorage.clear();
    cloud.copy = null;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe.each(providers)("stored through %s", (_name, provider) => {
    it.each([KEY, LEGACY_KEY])("is reported as unreadable (%s)", (key) => {
      localStorage.setItem(key, BROKEN);

      const manager = open(provider());

      expect(manager.getLoadResult()).toMatchObject({
        status: "refused",
        reason: "unreadable",
      });
      expect(manager.getState()).toBeNull();
      expect(localStorage.getItem(key)).toBe(BROKEN);
    });

    it("is kept when a new campaign replaces it", () => {
      localStorage.setItem(KEY, BROKEN);
      const manager = open(provider());

      manager.startNewCampaign(12345, "Clone");

      expect(setAside(KEY)).toEqual([BROKEN]);
      expect(open(provider()).getState()?.seed).toBe(12345);
    });
  });

  it("is not replaced by an older legacy save", () => {
    const legacy = JSON.stringify(newCampaign("Clone").state);
    localStorage.setItem(KEY, BROKEN);
    localStorage.setItem(LEGACY_KEY, legacy);

    const manager = open(new LocalStorageProvider());

    expect(manager.getState()).toBeNull();
    expect(manager.getLoadResult()).toMatchObject({ reason: "unreadable" });
    expect(localStorage.getItem(LEGACY_KEY)).toBe(legacy);
  });

  it("leaves a refused legacy save in place when a new campaign starts", () => {
    const refused = JSON.stringify({ version: "9.0.0", seed: 7 });
    localStorage.setItem(LEGACY_KEY, refused);
    const manager = open(new LocalStorageProvider());

    manager.startNewCampaign(12345, "Clone");

    expect(localStorage.getItem(LEGACY_KEY)).toBe(refused);
  });

  it("is not overwritten when it cannot be set aside", () => {
    localStorage.setItem(KEY, BROKEN);
    const manager = open(new LocalStorageProvider());
    const write = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key,
      value,
    ) {
      if (key.startsWith(`${KEY}.unreadable-`)) throw new Error("quota");
      write.call(this, key, value);
    });

    manager.startNewCampaign(12345, "Clone");

    expect(localStorage.getItem(KEY)).toBe(BROKEN);
  });

  it("gives way to a readable cloud copy", async () => {
    localStorage.setItem(KEY, BROKEN);
    cloud.copy = newCampaign("Clone").state;
    const manager = open(
      new SaveManager(new LocalStorageProvider(), new CloudSyncService()),
    );

    expect(await manager.loadWithSync()).toBe(true);
    expect(manager.getState()?.seed).toBe(12345);
    expect(localStorage.getItem(KEY)).toBe(BROKEN);
  });
});
