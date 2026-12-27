import type { StorageProvider } from "./StorageProvider";
import { Logger } from "@src/shared/Logger";

/**
 * StorageProvider implementation using browser's LocalStorage.
 * Data that cannot be parsed is copied to `<key>.unreadable-<time>` before
 * anything replaces it, and is not replaced if that copy fails.
 */
export class LocalStorageProvider implements StorageProvider {
  public save(key: string, data: unknown): void {
    try {
      const json = JSON.stringify(data);
      if (this.isUnreadable(key)) {
        const stored = localStorage.getItem(key) ?? "";
        localStorage.setItem(`${key}.unreadable-${Date.now()}`, stored);
      }
      localStorage.setItem(key, json);
    } catch (e) {
      Logger.error(`LocalStorageProvider: Failed to save key "${key}"`, e);
    }
  }

  public load<T>(key: string): T | null {
    try {
      const json = localStorage.getItem(key);
      if (json === null) return null;
      return JSON.parse(json);
    } catch (e) {
      Logger.error(`LocalStorageProvider: Failed to load key "${key}"`, e);
      return null;
    }
  }

  public isUnreadable(key: string): boolean {
    try {
      const json = localStorage.getItem(key);
      if (json === null) return false;
      JSON.parse(json);
      return false;
    } catch {
      return true;
    }
  }

  public remove(key: string, _deleteFromCloud?: boolean): void {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      Logger.error(`LocalStorageProvider: Failed to remove key "${key}"`, e);
    }
  }

  public clear(): void {
    try {
      localStorage.clear();
    } catch (e) {
      Logger.error("LocalStorageProvider: Failed to clear", e);
    }
  }
}
