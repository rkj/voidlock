import { vi } from "vitest";
import type { CampaignState } from "@src/shared/campaign_types";
import { MapGeneratorType } from "@src/shared/types";

/** In-memory stand-in for the Firebase Auth and Firestore SDK calls. */
export const fake = {
  docs: new Map<string, { data: CampaignState }>(),
  authListener: null as ((user: { uid: string } | null) => void) | null,
  /** When set, listeners get this user as soon as they subscribe. */
  currentUser: { uid: "u1" } as { uid: string } | null,
  signInAnonymously: vi.fn(),
  setDoc: vi.fn(),
  getDoc: vi.fn(),
  deleteDoc: vi.fn(),
  docId: `u1_voidlock_campaign_v1`,

  reset(): void {
    this.docs.clear();
    this.authListener = null;
    this.currentUser = { uid: "u1" };
    this.signInAnonymously.mockReset().mockResolvedValue({
      user: { uid: "u1" },
    });
    this.setDoc.mockReset().mockImplementation(async (ref, value) => {
      this.docs.set(ref, structuredClone({ data: value.data }));
    });
    this.getDoc.mockReset().mockImplementation(async (ref) => {
      const found = structuredClone(this.docs.get(ref));
      return { exists: () => !!found, data: () => found };
    });
    this.deleteDoc.mockReset().mockImplementation(async (ref) => {
      this.docs.delete(ref);
    });
  },
};

export const firestoreModule = {
  doc: (_db: unknown, _collection: string, id: string) => id,
  setDoc: (...args: unknown[]) => fake.setDoc(...args),
  getDoc: (...args: unknown[]) => fake.getDoc(...args),
  deleteDoc: (...args: unknown[]) => fake.deleteDoc(...args),
  serverTimestamp: () => 0,
};

export const authModule = {
  onAuthStateChanged: (
    _auth: unknown,
    listener: (user: { uid: string } | null) => void,
  ) => {
    fake.authListener = listener;
    if (fake.currentUser) listener(fake.currentUser);
  },
  signInAnonymously: (...args: unknown[]) => fake.signInAnonymously(...args),
};

export function makeCampaign(
  overrides: Partial<CampaignState> = {},
): CampaignState {
  return {
    version: "1.0.0",
    saveVersion: 1,
    lastModifiedAt: 1000,
    seed: 1,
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
    intel: 0,
    currentSector: 1,
    currentNodeId: null,
    nodes: [],
    roster: [],
    history: [],
    unlockedArchetypes: [],
    unlockedItems: [],
    ...overrides,
  };
}

export const flush = () => new Promise((resolve) => setTimeout(resolve, 20));
