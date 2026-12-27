/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ScreenManager } from "@src/renderer/ScreenManager";

describe("ScreenManager URL Sync", () => {
  let screenManager: ScreenManager;
  let onExternalChange: any;

  beforeEach(() => {
    // Mock DOM elements for screens
    document.body.innerHTML = `
      <div id="screen-main-menu" style="display: none;"></div>
      <div id="screen-campaign" style="display: none;"></div>
      <div id="screen-equipment" style="display: none;"></div>
      <div id="screen-mission-setup" style="display: none;">
        <div id="unit-style-preview"></div>
      </div>
      <div id="screen-equipment" style="display: none;"></div>
      <div id="screen-mission" style="display: none;"></div>
      <div id="screen-debrief" style="display: none;"></div>
      <div id="screen-campaign-summary" style="display: none;"></div>
      <div id="screen-statistics" style="display: none;"></div>
      <div id="screen-engineering" style="display: none;"></div>
      <div id="screen-settings" style="display: none;"></div>
    `;

    // Clear hash
    window.location.hash = "";

    onExternalChange = vi.fn((id, isCampaign) => {
      // @ts-ignore
      screenManager.show(id, false, isCampaign, false, true);
    });
    screenManager = new ScreenManager(onExternalChange);
  });

  it("should update URL hash when showing a screen", () => {
    screenManager.show("campaign");
    expect(window.location.hash).toBe("#campaign");
  });

  it("should handle empty hash as main-menu", async () => {
    screenManager.show("campaign");
    expect(window.location.hash).toBe("#campaign");

    screenManager.show("main-menu");
    // Going down the browser history is asynchronous.
    await vi.waitFor(() => expect(window.location.hash).toBe(""));
  });

  it("should sync screen when hash changes", async () => {
    // Initial state is main-menu
    expect(screenManager.getCurrentScreen()).toBe("main-menu");

    // Simulate hash change
    window.location.hash = "equipment";

    // Manually trigger sync because hashchange event is async in JSDOM sometimes or needs a tick
    // In real browser it would trigger, but here we can call syncWithUrl if we make it public or wait

    // Let's use the event listener
    window.dispatchEvent(new HashChangeEvent("hashchange"));

    expect(screenManager.getCurrentScreen()).toBe("equipment");
    expect(onExternalChange).toHaveBeenCalledWith("equipment", false);
  });

  it("should load state from hash on initialization", () => {
    window.location.hash = "statistics";
    const sm = new ScreenManager(() => {});
    const state = sm.loadPersistedState();
    expect(state?.screenId).toBe("statistics");
    expect(sm.getCurrentScreen()).toBe("statistics");
  });

  it("should update URL when goBack is called", async () => {
    screenManager.show("statistics");
    expect(window.location.hash).toBe("#statistics");

    screenManager.goBack();
    expect(screenManager.getCurrentScreen()).toBe("main-menu");
    await vi.waitFor(() => expect(window.location.hash).toBe(""));
  });

  it("should propagate the correct isCampaign flag on back/forward hash changes (voidlock-4rj05)", () => {
    // 1. Go to equipment with campaign active
    screenManager.show("equipment", true, true);
    expect(screenManager.getCurrentScreen()).toBe("equipment");

    // 2. Go to settings (not in campaign)
    screenManager.show("settings", true, false);
    expect(screenManager.getCurrentScreen()).toBe("settings");

    // Reset internal transition state for JSDOM test environment
    (screenManager as any).isInternalTransition = false;

    // 3. Simulate browser back navigation (hash changes back to #equipment)
    window.location.hash = "equipment";
    window.dispatchEvent(new HashChangeEvent("hashchange"));

    // 4. Verify that the correct screen is loaded with isCampaign = true (retrieved from context)
    expect(screenManager.getCurrentScreen()).toBe("equipment");
    expect(onExternalChange).toHaveBeenLastCalledWith("equipment", true);
  });
});
