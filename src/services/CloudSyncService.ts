import type { User } from "firebase/auth";
import type * as FirestoreNS from "firebase/firestore";
import type * as AuthNS from "firebase/auth";
import type * as FirebaseBootstrap from "./firebase";
import { isFirebaseConfigured } from "./firebaseConfig";
import {
  CampaignStateSchema,
  CampaignSummarySchema,
} from "@src/shared/schemas/campaign";
import type {
  CampaignState,
  CampaignSummary,
} from "@src/shared/campaign_types";
import { Logger } from "@src/shared/Logger";
import { APP_VERSION } from "@src/shared/version";

/**
 * Lazily-loaded firebase modules. The SDK is only downloaded when cloud sync
 * is configured AND enabled (voidlock-aiu1o) — every import of firebase code
 * in this file must stay dynamic (type-only imports are fine).
 */
interface FirebaseModules {
  firestore: typeof FirestoreNS;
  auth: typeof AuthNS;
  app: typeof FirebaseBootstrap;
}

/**
 * Service for syncing campaign data with Firebase Cloud Storage.
 */
export class CloudSyncService {
  private userId: string | null = null;
  private user: User | null = null;
  private listening: boolean = false;
  private userDesiredSync: boolean = true;
  private initialized: boolean = false;
  private initializationPromise: Promise<void> | null = null;
  private onAuthStateChangedCallbacks: ((user: User | null) => void)[] = [];
  private modulesPromise: Promise<FirebaseModules> | null = null;

  private loadFirebase(): Promise<FirebaseModules> {
    this.modulesPromise ??= Promise.all([
      import("./firebase"),
      import("firebase/firestore"),
      import("firebase/auth"),
    ])
      .then(([app, firestore, auth]) => ({ app, firestore, auth }))
      .catch((error: unknown) => {
        this.modulesPromise = null; // Allow a later attempt
        throw error;
      });
    return this.modulesPromise;
  }

  /**
   * Sets whether the user desires to use cloud sync.
   */
  setEnabled(enabled: boolean): void {
    this.userDesiredSync = enabled;
  }

  /**
   * Initializes the service, ensuring the user is authenticated (anonymously if needed).
   * Never rejects: cloud sync is optional, so a failure only leaves it unavailable.
   * A later call tries again.
   */
  initialize(): Promise<void> {
    if (!isFirebaseConfigured || !this.userDesiredSync) {
      this.initialized = true;
      return Promise.resolve();
    }
    if (this.user) return Promise.resolve();

    this.initializationPromise ??= this.connect()
      .catch((error: unknown) => {
        Logger.warn("CloudSyncService: Cloud sync is unavailable:", error);
      })
      .finally(() => {
        this.initialized = true;
        this.initializationPromise = null;
      });
    return this.initializationPromise;
  }

  private async connect(): Promise<void> {
    const { app, auth: authMod } = await this.loadFirebase();
    const fbAuth = app.auth;
    if (!fbAuth) return;

    if (this.listening) {
      await this.signInAnonymously(authMod, fbAuth);
      return;
    }

    await new Promise<void>((resolve) => {
      authMod.onAuthStateChanged(fbAuth, (user) => {
        if (user) {
          this.setUser(user);
          resolve();
        } else {
          this.user = null;
          this.userId = null;
          void this.signInAnonymously(authMod, fbAuth).then(resolve);
        }
      });
      this.listening = true;
    });
  }

  private async signInAnonymously(
    authMod: typeof AuthNS,
    fbAuth: AuthNS.Auth,
  ): Promise<void> {
    if (!this.userDesiredSync) return;
    try {
      const credential = await authMod.signInAnonymously(fbAuth);
      this.setUser(credential.user);
    } catch (error) {
      Logger.error("Firebase anonymous sign-in failed:", error);
    }
  }

  private setUser(user: User): void {
    this.user = user;
    this.userId = user.uid;
    this.initialized = true;
    this.notifyAuthStateChanged(user);
  }

  /**
   * Connects if needed. The player's current setting governs the result.
   */
  private async ensureReady(): Promise<boolean> {
    if (!this.isSyncEnabled()) await this.initialize();
    return this.isSyncEnabled();
  }

  /**
   * Signs in with Google.
   */
  async signInWithGoogle(): Promise<void> {
    if (!isFirebaseConfigured) {
      throw new Error("Firebase not configured");
    }
    const { app, auth: authMod } = await this.loadFirebase();
    const provider = new authMod.GoogleAuthProvider();
    try {
      if (this.user?.isAnonymous) {
        // Link anonymous account to Google
        await authMod.linkWithPopup(this.user, provider);
      } else {
        const fbAuth = app.auth;
        if (!fbAuth) throw new Error("Firebase Auth not initialized");
        await authMod.signInWithPopup(fbAuth, provider);
      }
    } catch (error) {
      Logger.error("Google sign-in/link failed:", error);
      throw error;
    }
  }

  /**
   * Signs in with GitHub.
   */
  async signInWithGithub(): Promise<void> {
    if (!isFirebaseConfigured) {
      throw new Error("Firebase not configured");
    }
    const { app, auth: authMod } = await this.loadFirebase();
    const provider = new authMod.GithubAuthProvider();
    try {
      if (this.user?.isAnonymous) {
        // Link anonymous account to GitHub
        await authMod.linkWithPopup(this.user, provider);
      } else {
        const fbAuth = app.auth;
        if (!fbAuth) throw new Error("Firebase Auth not initialized");
        await authMod.signInWithPopup(fbAuth, provider);
      }
    } catch (error) {
      Logger.error("GitHub sign-in/link failed:", error);
      throw error;
    }
  }

  /**
   * Signs out.
   */
  async signOut(): Promise<void> {
    if (!isFirebaseConfigured) return;
    const { app, auth: authMod } = await this.loadFirebase();
    const fbAuth = app.auth;
    if (!fbAuth) return;
    try {
      await authMod.signOut(fbAuth);
      // After sign out, initialize will be called by onAuthStateChanged to sign in anonymously
    } catch (error) {
      Logger.error("Sign out failed:", error);
      throw error;
    }
  }

  /**
   * Subscribes to auth state changes.
   */
  onAuthStateChanged(callback: (user: User | null) => void): () => void {
    this.onAuthStateChangedCallbacks.push(callback);
    // Immediately call with current state if initialized
    if (this.initialized) {
      callback(this.user);
    }
    return () => {
      this.onAuthStateChangedCallbacks =
        this.onAuthStateChangedCallbacks.filter((c) => c !== callback);
    };
  }

  private notifyAuthStateChanged(user: User | null): void {
    this.onAuthStateChangedCallbacks.forEach((callback) => callback(user));
  }

  /**
   * Saves a campaign to the cloud. Resolves false if sync is off or unavailable.
   */
  async saveCampaign(
    campaignId: string,
    data: CampaignState,
  ): Promise<boolean> {
    if (!(await this.ensureReady())) return false;

    const { app, firestore } = await this.loadFirebase();
    if (!this.isSyncEnabled()) return false;
    const docId = `${this.userId}_${campaignId}`;
    const db = app.db;
    if (!db) throw new Error("Firebase Firestore not initialized");
    const docRef = firestore.doc(db, "campaigns", docId);

    // Metadata helps with listing without downloading the full campaign state
    await firestore.setDoc(
      docRef,
      {
        userId: this.userId,
        campaignId,
        updatedAt: firestore.serverTimestamp(),
        clientVersion: APP_VERSION,
        data,
        metadata: {
          sector: data.currentSector,
          difficulty: data.rules.difficulty,
          status: data.status,
          soldierCount: data.roster.length,
        },
      },
      { merge: true },
    );
    return true;
  }

  /**
   * Loads a campaign from the cloud.
   */
  async loadCampaign(campaignId: string): Promise<CampaignState | null> {
    if (!(await this.ensureReady())) return null;

    const { app, firestore } = await this.loadFirebase();
    if (!this.isSyncEnabled()) return null;
    const docId = `${this.userId}_${campaignId}`;
    const db = app.db;
    if (!db) throw new Error("Firebase Firestore not initialized");
    const docRef = firestore.doc(db, "campaigns", docId);
    const snapshot = await firestore.getDoc(docRef);

    if (!this.isSyncEnabled() || !snapshot.exists()) return null;

    const docData = snapshot.data();

    // Validate with Zod schema from ADR-0033
    const result = CampaignStateSchema.safeParse(docData.data);

    if (!result.success) {
      Logger.error("Invalid cloud save data:", result.error);
      return null;
    }

    return result.data as CampaignState;
  }

  /**
   * Lists all campaigns for the current user.
   */
  async listCampaigns(): Promise<CampaignSummary[]> {
    if (!(await this.ensureReady())) return [];

    const { app, firestore } = await this.loadFirebase();
    if (!this.isSyncEnabled()) return [];
    const db = app.db;
    if (!db) throw new Error("Firebase Firestore not initialized");
    const campaignsRef = firestore.collection(db, "campaigns");
    const q = firestore.query(
      campaignsRef,
      firestore.where("userId", "==", this.userId),
    );
    const querySnapshot = await firestore.getDocs(q);

    const summaries: CampaignSummary[] = [];
    querySnapshot.forEach((docSnapshot) => {
      const data = docSnapshot.data();
      const updatedAt =
        data.updatedAt instanceof firestore.Timestamp
          ? data.updatedAt.toMillis()
          : Date.now();

      const rawSummary = {
        campaignId: data.campaignId,
        updatedAt,
        sector: data.metadata?.sector,
        difficulty: data.metadata?.difficulty,
        status: data.metadata?.status,
        soldierCount: data.metadata?.soldierCount,
      };

      const result = CampaignSummarySchema.safeParse(rawSummary);
      if (result.success) {
        summaries.push(result.data as CampaignSummary);
      } else {
        Logger.warn(
          `CloudSyncService: Invalid summary for ${data.campaignId}:`,
          result.error,
        );
      }
    });

    // Sort by most recently updated
    return summaries.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /**
   * Deletes a campaign from the cloud. Rejects if it cannot be done now.
   */
  async deleteCampaign(campaignId: string): Promise<void> {
    const unavailable = "Cloud sync is off or unavailable";
    if (!(await this.ensureReady())) throw new Error(unavailable);

    const { app, firestore } = await this.loadFirebase();
    if (!this.isSyncEnabled()) throw new Error(unavailable);
    const docId = `${this.userId}_${campaignId}`;
    const db = app.db;
    if (!db) throw new Error("Firebase Firestore not initialized");
    const docRef = firestore.doc(db, "campaigns", docId);

    try {
      await firestore.deleteDoc(docRef);
    } catch (error) {
      Logger.error(`CloudSyncService: Failed to delete ${campaignId}:`, error);
      throw error;
    }
  }

  getUserId(): string | null {
    return this.userId;
  }

  getUser(): User | null {
    return this.user;
  }

  isAnonymous(): boolean {
    return this.user?.isAnonymous ?? true;
  }

  isSyncEnabled(): boolean {
    return this.userDesiredSync && this.userId !== null;
  }

  isConfigured(): boolean {
    return isFirebaseConfigured;
  }
}
