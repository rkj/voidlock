/**
 * Interface for persistent storage.
 * Allows the CampaignManager to be agnostic of the storage medium (LocalStorage, File, etc.)
 */
export interface StorageProvider {
  /**
   * Save data to storage.
   * @param key Unique key for the data.
   * @param data Data to save (will be serialized to JSON).
   */
  save(key: string, data: unknown): void;

  /**
   * Load data from storage.
   * @param key Unique key for the data.
   * @returns The parsed data, or null if not found.
   */
  load<T>(key: string): T | null;

  /**
   * Optional: Whether something is stored under the key but cannot be parsed.
   * `load` returns null for such data, as it does for no data.
   */
  isUnreadable?(key: string): boolean;

  /**
   * Remove data from storage.
   * @param key Unique key for the data.
   * @param deleteFromCloud Optional: If true, also attempts to delete from cloud (if supported).
   */
  remove(key: string, deleteFromCloud?: boolean): void;

  /**
   * Clear all data from storage.
   */
  clear(): void;

  /**
   * Optional: Returns the current synchronization status.
   */
  getSyncStatus?(): string;

  /**
   * Optional: Loads data from storage and optionally performs a cloud sync check.
   * @param key Unique key for the data.
   */
  loadWithSync?<T>(key: string): Promise<T | null>;

  /**
   * Optional: Returns the cloud sync service associated with this provider.
   */
  getCloudSync?(): unknown;
}
