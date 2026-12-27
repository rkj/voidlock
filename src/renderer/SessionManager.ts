import type { ScreenId } from "@src/renderer/ScreenManager";
import { Logger } from "@src/shared/Logger";

/**
 * Remembers the screen across page loads. It is a convenience: storage that is
 * denied or full must never stop the player from moving between screens.
 */
export class SessionManager {
  private static readonly STORAGE_KEY = "voidlock_session_state";

  public saveState(screenId: ScreenId, isCampaign: boolean = false): void {
    this.attempt(() => {
      localStorage.setItem(
        SessionManager.STORAGE_KEY,
        JSON.stringify({ screenId, isCampaign }),
      );
      localStorage.setItem(
        `${SessionManager.STORAGE_KEY}_screen_${screenId}`,
        JSON.stringify({ isCampaign }),
      );
    });
  }

  public getScreenCampaignContext(screenId: ScreenId): boolean {
    const data = this.attempt(() =>
      localStorage.getItem(`${SessionManager.STORAGE_KEY}_screen_${screenId}`),
    );
    if (!data) return false;
    try {
      return !!JSON.parse(data).isCampaign;
    } catch {
      return false;
    }
  }

  public loadState(): { screenId: ScreenId; isCampaign: boolean } | null {
    const data = this.attempt(() =>
      localStorage.getItem(SessionManager.STORAGE_KEY),
    );
    if (!data) return null;
    try {
      const parsed = JSON.parse(data);
      return {
        screenId: parsed.screenId || null,
        isCampaign: !!parsed.isCampaign,
      };
    } catch (e) {
      Logger.error("Failed to parse session state", e);
      return null;
    }
  }

  public clearState(): void {
    this.attempt(() => localStorage.removeItem(SessionManager.STORAGE_KEY));
  }

  private attempt<T>(access: () => T): T | null {
    try {
      return access();
    } catch (e) {
      Logger.warn("Session storage is unavailable", e);
      return null;
    }
  }
}
