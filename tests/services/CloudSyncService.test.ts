import { describe, it, expect, vi, beforeEach } from "vitest";
import { CloudSyncService } from "@src/services/CloudSyncService";
import { CampaignState } from "@src/shared/campaign_types";
import { MapGeneratorType } from "@src/shared/types/map";
import { APP_VERSION } from "@src/shared/version";
import { deleteDoc } from "firebase/firestore";

// Mock firebase
vi.mock("firebase/app", () => ({
  initializeApp: vi.fn(() => ({})),
}));

const mockDoc = vi.fn();
const mockSetDoc = vi.fn();
const mockGetDoc = vi.fn();
const mockGetDocs = vi.fn();
const mockCollection = vi.fn();
const mockQuery = vi.fn();
const mockWhere = vi.fn();
const mockServerTimestamp = vi.fn(() => "server-timestamp");

const { MockTimestamp } = vi.hoisted(() => {
  class InnerMockTimestamp {
    constructor(public ms: number) {}
    toMillis() {
      return this.ms;
    }
    static fromMillis(ms: number) {
      return new InnerMockTimestamp(ms);
    }
    static now() {
      return new InnerMockTimestamp(Date.now());
    }
  }
  return { MockTimestamp: InnerMockTimestamp };
});

vi.mock("firebase/firestore", () => ({
  getFirestore: vi.fn(() => ({})),
  initializeFirestore: vi.fn(() => ({})),
  persistentLocalCache: vi.fn(() => ({})),
  persistentMultipleTabManager: vi.fn(() => ({})),
  doc: (...args: any[]) => mockDoc(...args),
  setDoc: (...args: any[]) => mockSetDoc(...args),
  getDoc: (...args: any[]) => mockGetDoc(...args),
  getDocs: (...args: any[]) => mockGetDocs(...args),
  collection: (...args: any[]) => mockCollection(...args),
  query: (...args: any[]) => mockQuery(...args),
  where: (...args: any[]) => mockWhere(...args),
  deleteDoc: vi.fn().mockResolvedValue(undefined),
  serverTimestamp: () => mockServerTimestamp(),
  Timestamp: MockTimestamp,
}));

const mockSignInAnonymously = vi.fn();
const mockOnAuthStateChanged = vi.fn();
const mockSignInWithPopup = vi.fn();
const mockLinkWithPopup = vi.fn();
const mockSignOut = vi.fn();

vi.mock("firebase/auth", () => ({
  getAuth: vi.fn(() => ({})),
  signInAnonymously: (...args: any[]) => mockSignInAnonymously(...args),
  onAuthStateChanged: (auth: any, cb: any) => mockOnAuthStateChanged(auth, cb),
  signInWithPopup: (...args: any[]) => mockSignInWithPopup(...args),
  linkWithPopup: (...args: any[]) => mockLinkWithPopup(...args),
  signOut: (...args: any[]) => mockSignOut(...args),
  GoogleAuthProvider: class {},
  GithubAuthProvider: class {},
}));

// Mock the firebase bootstrap and env-config modules
vi.mock("@src/services/firebase", () => ({
  db: {},
  auth: {},
  isFirebaseConfigured: true,
}));

vi.mock("@src/services/firebaseConfig", () => ({
  firebaseConfig: {},
  isFirebaseConfigured: true,
}));

describe("CloudSyncService", () => {
  let service: CloudSyncService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CloudSyncService();
    mockDoc.mockReturnValue({ id: "mock-doc" });
  });

  it("should initialize with anonymous auth if not logged in", async () => {
    mockOnAuthStateChanged.mockImplementation((_auth, cb) => {
      // Simulate no user initially
      cb(null);
    });

    mockSignInAnonymously.mockResolvedValue({
      user: { uid: "test-uid" },
    });

    await service.initialize();

    expect(mockSignInAnonymously).toHaveBeenCalled();
    expect(service.getUserId()).toBe("test-uid");
    expect(service.isSyncEnabled()).toBe(true);
  });

  it("should initialize with existing user", async () => {
    mockOnAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ uid: "existing-uid" });
    });

    await service.initialize();

    expect(mockSignInAnonymously).not.toHaveBeenCalled();
    expect(service.getUserId()).toBe("existing-uid");
  });

  it("should save campaign", async () => {
    mockOnAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ uid: "test-uid" });
    });

    const mockCampaign: CampaignState = {
      version: "0.1.0",
      seed: 123,
      status: "Active",
      rules: {
        mode: "Preset",
        difficulty: "Standard",
        deathRule: "Clone",
        allowTacticalPause: true,
        mapGeneratorType: MapGeneratorType.DenseShip,
        difficultyScaling: 1,
        resourceScarcity: 1,
        startingScrap: 500,
        mapGrowthRate: 1,
        baseEnemyCount: 3,
        enemyGrowthPerMission: 1,
        economyMode: "Open",
        skipPrologue: false,
      },
      scrap: 100,
      intel: 50,
      currentSector: 1,
      currentNodeId: "node-1",
      nodes: [],
      roster: [],
      history: [],
      unlockedArchetypes: ["assault", "medic", "scout", "heavy"],
      unlockedItems: [],
      saveVersion: 1,
      lastModifiedAt: 0,
    };

    await service.saveCampaign("camp-1", mockCampaign);

    expect(mockSetDoc).toHaveBeenCalledWith(
      expect.objectContaining({ id: "mock-doc" }),
      expect.objectContaining({
        userId: "test-uid",
        campaignId: "camp-1",
        clientVersion: APP_VERSION,
        data: mockCampaign,
        metadata: expect.objectContaining({
          sector: 1,
          difficulty: "Standard",
        }),
      }),
      { merge: true },
    );
  });

  it("should load campaign", async () => {
    mockOnAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ uid: "test-uid" });
    });

    const mockCampaignData = {
      version: "0.1.0",
      seed: 123,
      status: "Active",
      rules: {
        mode: "Preset",
        difficulty: "Standard",
        deathRule: "Clone",
        allowTacticalPause: true,
        mapGeneratorType: MapGeneratorType.DenseShip,
        difficultyScaling: 1,
        resourceScarcity: 1,
        startingScrap: 500,
        mapGrowthRate: 1,
        baseEnemyCount: 3,
        enemyGrowthPerMission: 1,
        economyMode: "Open",
        skipPrologue: false,
      },
      scrap: 100,
      intel: 50,
      currentSector: 1,
      currentNodeId: "node-1",
      nodes: [],
      roster: [],
      history: [],
      unlockedArchetypes: ["assault", "medic", "scout", "heavy"],
      unlockedItems: [],
      saveVersion: 1,
      lastModifiedAt: 0,
    };

    mockGetDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ data: mockCampaignData }),
    });

    const loaded = await service.loadCampaign("camp-1");

    expect(loaded).toEqual(mockCampaignData);
  });

  it("should list campaigns", async () => {
    mockOnAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ uid: "test-uid" });
    });

    const mockDocs = [
      {
        data: () => ({
          campaignId: "camp-1",
          updatedAt: new MockTimestamp(1000),
          metadata: {
            sector: 1,
            difficulty: "Standard",
            status: "Active",
            soldierCount: 4,
          },
        }),
      },
      {
        data: () => ({
          campaignId: "camp-2",
          updatedAt: new MockTimestamp(2000),
          metadata: {
            sector: 2,
            difficulty: "Ironman",
            status: "Active",
            soldierCount: 3,
          },
        }),
      },
    ];

    mockGetDocs.mockResolvedValue({
      forEach: (cb: any) => mockDocs.forEach(cb),
    });

    const list = await service.listCampaigns();

    expect(list).toHaveLength(2);
    expect(list[0].campaignId).toBe("camp-2"); // Sorted by updatedAt desc
    expect(list[1].campaignId).toBe("camp-1");
  });

  it("should delete campaign", async () => {
    mockOnAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ uid: "test-uid" });
    });

    await service.deleteCampaign("camp-1");

    expect(mockDoc).toHaveBeenCalledWith(
      expect.anything(),
      "campaigns",
      "test-uid_camp-1",
    );
    expect(vi.mocked(deleteDoc)).toHaveBeenCalled();
  });

  it("should return anonymous status correctly", async () => {
    mockOnAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ uid: "anon-uid", isAnonymous: true });
    });
    await service.initialize();
    expect(service.isAnonymous()).toBe(true);

    mockOnAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ uid: "real-uid", isAnonymous: false });
    });
    // Need a new service or to re-trigger internal state
    const realService = new CloudSyncService();
    await realService.initialize();
    expect(realService.isAnonymous()).toBe(false);
  });

  it("should link anonymous user to google", async () => {
    mockOnAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ uid: "anon-uid", isAnonymous: true });
    });
    await service.initialize();

    await service.signInWithGoogle();
    expect(mockLinkWithPopup).toHaveBeenCalled();
    expect(mockSignInWithPopup).not.toHaveBeenCalled();
  });

  it("should sign in with google if not anonymous", async () => {
    mockOnAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ uid: "real-uid", isAnonymous: false });
    });
    await service.initialize();

    await service.signInWithGoogle();
    expect(mockSignInWithPopup).toHaveBeenCalled();
    expect(mockLinkWithPopup).not.toHaveBeenCalled();
  });

  it("should sign out", async () => {
    await service.signOut();
    expect(mockSignOut).toHaveBeenCalled();
  });

  it("should notify auth state change listeners", async () => {
    let capturedUser: any = null;
    service.onAuthStateChanged((user) => {
      capturedUser = user;
    });

    mockOnAuthStateChanged.mockImplementation((_auth, cb) => {
      cb({ uid: "notified-uid" });
    });
    await service.initialize();

    expect(capturedUser).toEqual({ uid: "notified-uid" });
  });
});
