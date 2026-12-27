import { describe, it, expect, vi, beforeEach } from "vitest";
import { CloudSyncService } from "@src/services/CloudSyncService";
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

describe("Regression: cloud sync preference (voidlock-n068f)", () => {
  let service: CloudSyncService;

  beforeEach(() => {
    fake.reset();
    service = new CloudSyncService();
  });

  it("connects when enabled after a disabled start", async () => {
    service.setEnabled(false);
    await service.initialize();
    expect(service.isSyncEnabled()).toBe(false);

    service.setEnabled(true);
    await service.initialize();

    expect(service.isSyncEnabled()).toBe(true);
    await service.saveCampaign("voidlock_campaign_v1", makeCampaign());
    expect(fake.docs.has(fake.docId)).toBe(true);
  });

  it("stays off when a late auth callback arrives after disabling", async () => {
    fake.currentUser = null;
    const pending = service.initialize();
    await flush();

    service.setEnabled(false);
    fake.authListener?.({ uid: "u1" });
    await pending;

    expect(service.isSyncEnabled()).toBe(false);
    await service.saveCampaign("voidlock_campaign_v1", makeCampaign());
    await service.loadCampaign("voidlock_campaign_v1");
    expect(fake.setDoc).not.toHaveBeenCalled();
    expect(fake.getDoc).not.toHaveBeenCalled();
  });

  it("does not sign in when disabled while the SDK is loading", async () => {
    fake.currentUser = null;
    const pending = service.initialize();
    service.setEnabled(false);
    await flush();
    fake.authListener?.(null);
    await pending;

    expect(fake.signInAnonymously).not.toHaveBeenCalled();

    service.setEnabled(true);
    await service.initialize();
    expect(service.isSyncEnabled()).toBe(true);
  });

  it("retries after a failed sign-in", async () => {
    fake.currentUser = null;
    fake.signInAnonymously.mockRejectedValueOnce(new Error("offline"));
    const pending = service.initialize();
    await flush();
    fake.authListener?.(null);
    await pending;
    expect(service.isSyncEnabled()).toBe(false);

    await service.initialize();
    expect(service.isSyncEnabled()).toBe(true);
  });
});
