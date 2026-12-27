import type { StorageProvider } from "@src/engine/persistence/StorageProvider";
import { LocalStorageProvider } from "@src/engine/persistence/LocalStorageProvider";
import { CloudSyncService } from "./CloudSyncService";
import type { CampaignState } from "@src/shared/campaign_types";
import { Logger } from "@src/shared/Logger";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";

export enum SyncStatus {
  SYNCED = "synced",
  SYNCING = "syncing",
  LOCAL_ONLY = "local-only",
}

/** Local record of a campaign deletion the cloud has not confirmed yet. */
const DELETION_KEY = "voidlock_campaign_pending_delete";

interface PendingDeletion {
  deletedAt: number;
}

/**
 * Erases everything stored on this device, except the record of a cloud
 * deletion still owed: without it the abandoned campaign returns with the next
 * sync (voidlock-ggdir).
 */
export function clearLocalData(): void {
  const owed = localStorage.getItem(DELETION_KEY);
  localStorage.clear();
  if (owed !== null) localStorage.setItem(DELETION_KEY, owed);
}

/**
 * Manages game saves by wrapping LocalStorage (primary) and CloudSyncService (backup).
 * Implements a local-first, async-cloud strategy with conflict resolution.
 */
export class SaveManager implements StorageProvider {
  private localStorage: StorageProvider;
  private cloudSync: CloudSyncService;
  private syncInProgress: boolean = false;
  private pendingSync: { key: string; data: CampaignState } | null = null;
  private lastSyncFailed: boolean = false;
  /** "now": the player just asked. "retry": an earlier attempt failed. */
  private queuedDeletion: "now" | "retry" | null = null;

  constructor(localStorage?: StorageProvider, cloudSync?: CloudSyncService) {
    this.localStorage = localStorage ?? new LocalStorageProvider();
    this.cloudSync = cloudSync ?? new CloudSyncService();
  }

  /**
   * Returns the current synchronization status.
   */
  public getSyncStatus(): SyncStatus {
    if (!this.cloudSync.isSyncEnabled()) {
      return SyncStatus.LOCAL_ONLY;
    }
    if (this.syncInProgress || this.pendingSync || this.queuedDeletion) {
      return SyncStatus.SYNCING;
    }
    if (this.lastSyncFailed) {
      return SyncStatus.LOCAL_ONLY;
    }
    return SyncStatus.SYNCED;
  }

  public getCloudSync(): CloudSyncService {
    return this.cloudSync;
  }

  /**
   * Save data to storage. Always saves locally first for speed, then syncs to cloud.
   * @param key Unique key for the data.
   * @param data Data to save (will be serialized to JSON).
   */
  public save(key: string, data: unknown): void {
    if (key === CAMPAIGN_DEFAULTS.STORAGE_KEY && data) {
      this.bumpSaveVersion(key, data as CampaignState);
    }

    // Always save locally first (fast, reliable)
    this.localStorage.save(key, data);

    // If it's the campaign save, trigger async cloud sync
    if (key === CAMPAIGN_DEFAULTS.STORAGE_KEY && data) {
      this.syncToCloud(key, data as CampaignState);
    }
  }

  /**
   * Load data from storage.
   * @param key Unique key for the data.
   * @returns The parsed data, or null if not found.
   */
  public load<T>(key: string): T | null {
    // Synchronous load only returns local data to prevent blocking
    return this.localStorage.load<T>(key);
  }

  public isUnreadable(key: string): boolean {
    return this.localStorage.isUnreadable?.(key) ?? false;
  }

  /**
   * Loads data from storage and optionally performs a cloud sync check.
   * Use this during application startup or when explicit sync is desired.
   * @param key Unique key for the data.
   * @returns The latest data after conflict resolution.
   */
  public async loadWithSync<T>(key: string): Promise<T | null> {
    // Only sync campaign data to cloud
    if (key !== CAMPAIGN_DEFAULTS.STORAGE_KEY) {
      return this.localStorage.load<T>(key);
    }

    try {
      // Check cloud for newer version
      let cloud = await this.cloudSync.loadCampaign(key);

      // Read local only now: it may have been saved or deleted meanwhile
      const local = this.localStorage.load<CampaignState>(key);

      const deletion = this.pendingDeletion();
      if (deletion) {
        if (cloud && !this.isNewerThan(cloud, deletion)) cloud = null;
        this.queuedDeletion ??= "retry";
        void this.processQueue();
      }

      if (!cloud) return local as T | null;
      if (!local) return cloud as unknown as T;

      // Conflict resolution
      const resolved = this.resolveConflict(local, cloud);

      // If cloud won, update local storage
      if (resolved === cloud) {
        this.localStorage.save(key, resolved);
      }

      return resolved as unknown as T;
    } catch (err) {
      Logger.warn("SaveManager: Failed to load from cloud, using local:", err);
      return this.localStorage.load<T>(key);
    }
  }

  /**
   * Remove data from storage. Removing the campaign is a deletion the player
   * asked for, so the cloud copy goes too, now or on a later attempt.
   * @param key Unique key for the data.
   * @param deleteFromCloud Pass false to remove the local copy only.
   */
  public remove(key: string, deleteFromCloud: boolean = true): void {
    this.localStorage.remove(key);

    if (deleteFromCloud && key === CAMPAIGN_DEFAULTS.STORAGE_KEY) {
      this.deleteFromCloud();
    }
  }

  /**
   * Clear all data from storage.
   */
  public clear(): void {
    this.localStorage.clear();
  }

  private deleteFromCloud(): void {
    const deletion: PendingDeletion = { deletedAt: Date.now() };
    this.localStorage.save(DELETION_KEY, deletion);
    this.pendingSync = null; // Never upload what was just deleted
    this.queuedDeletion = "now";
    void this.processQueue();
  }

  private pendingDeletion(): PendingDeletion | null {
    return this.localStorage.load<PendingDeletion>(DELETION_KEY);
  }

  private isNewerThan(
    cloud: CampaignState,
    deletion: PendingDeletion,
  ): boolean {
    return (cloud.lastModifiedAt ?? 0) > deletion.deletedAt;
  }

  /**
   * Counts saves of one campaign, continuing from the stored copy.
   */
  private bumpSaveVersion(key: string, data: CampaignState): void {
    const stored = this.localStorage.load<CampaignState>(key);
    const storedVersion =
      stored?.seed === data.seed ? (stored.saveVersion ?? 0) : 0;
    data.saveVersion = Math.max(data.saveVersion ?? 0, storedVersion) + 1;
  }

  /**
   * Performs async cloud sync using a coalescing queue.
   */
  private syncToCloud(campaignId: string, data: CampaignState): void {
    // Always update pending with latest data
    this.pendingSync = { key: campaignId, data };

    void this.processQueue();
  }

  /**
   * Processes queued cloud work sequentially, so a deletion never overtakes
   * an upload that is still in flight.
   */
  private async processQueue(): Promise<void> {
    if (this.syncInProgress) return;

    this.syncInProgress = true;
    this.lastSyncFailed = false;

    // A failure consumes its request, so this cannot retry forever; anything
    // queued meanwhile still gets its turn.
    while (this.queuedDeletion || this.pendingSync) {
      try {
        if (this.queuedDeletion) {
          const mode = this.queuedDeletion;
          this.queuedDeletion = null;
          await this.runDeletion(mode);
        } else if (this.pendingSync) {
          const { key, data } = this.pendingSync;
          this.pendingSync = null; // Clear before starting so new requests can enqueue
          const written = await this.cloudSync.saveCampaign(key, data);
          // The upload replaced the deleted campaign's cloud copy
          if (written && !this.queuedDeletion) {
            this.localStorage.remove(DELETION_KEY);
          }
        }
        this.lastSyncFailed = false;
      } catch (err) {
        Logger.warn("SaveManager: Cloud sync failed:", err);
        this.lastSyncFailed = true;
      }
    }

    this.syncInProgress = false;
  }

  private async runDeletion(mode: "now" | "retry"): Promise<void> {
    const deletion = this.pendingDeletion();
    if (!deletion) return;
    const key = CAMPAIGN_DEFAULTS.STORAGE_KEY;

    if (mode === "retry") {
      // Another device may have started a campaign since the deletion
      const cloud = await this.cloudSync.loadCampaign(key);
      if (cloud && this.isNewerThan(cloud, deletion)) {
        this.localStorage.remove(DELETION_KEY);
        return;
      }
    }

    await this.cloudSync.deleteCampaign(key);
    this.localStorage.remove(DELETION_KEY);
  }

  /**
   * Resolves conflicts between local and cloud saves using version and timestamp comparison.
   */
  private resolveConflict(
    local: CampaignState,
    cloud: CampaignState,
  ): CampaignState {
    const localVer = local.saveVersion ?? 0;
    const cloudVer = cloud.saveVersion ?? 0;
    const localTime = local.lastModifiedAt ?? 0;
    const cloudTime = cloud.lastModifiedAt ?? 0;

    // Save counts only compare within one campaign
    if (local.seed !== cloud.seed) {
      return cloudTime > localTime ? cloud : local;
    }

    // A newer local save is never replaced by an older cloud copy
    if (localTime > cloudTime) return local;

    if (cloudVer > localVer) {
      Logger.info(
        `SaveManager: Cloud save is newer (v${cloudVer} > v${localVer}). Using cloud save.`,
      );
      return cloud;
    }

    if (localVer > cloudVer) {
      Logger.info(
        `SaveManager: Local save is newer (v${localVer} > v${cloudVer}). Cloud will be updated on next save.`,
      );
      return local;
    }

    // Versions are equal, check timestamps
    if (cloudTime > localTime) {
      Logger.info(
        `SaveManager: Versions equal (v${localVer}), but cloud timestamp is newer. Using cloud save.`,
      );
      return cloud;
    }

    return local;
  }
}
