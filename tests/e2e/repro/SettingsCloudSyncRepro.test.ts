import { describe, it, expect, afterAll, beforeAll } from "vitest";
import { getNewPage, closeBrowser } from "../utils/puppeteer";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enCorporate } from "@src/renderer/i18n/locales/en-corporate";

describe("Settings Cloud Sync Repro", () => {
  let page: Page;

  beforeAll(async () => {
    page = await getNewPage();
  });

  afterAll(async () => {
    await closeBrowser();
  });

  it("should show 'Service Unavailable' when Firebase is not configured", async () => {
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForSelector("#screen-main-menu.title-splash-complete", { timeout: 10000 });

    // Go to Settings
    await page.waitForSelector("#btn-menu-settings");
    
    // Mock missing Firebase config in registry
    await page.evaluate(() => {
      const app = (window as any).GameAppInstance;
      if (app && app.registry && app.registry.cloudSync) {
        app.registry.cloudSync.isConfigured = () => false;
      }
      if (app && app.settingsScreen && (app.settingsScreen as any).cloudSync) {
        (app.settingsScreen as any).cloudSync.isConfigured = () => false;
      }
    });

    await page.click("#btn-menu-settings");

    // Wait for settings screen
    await page.waitForSelector("#screen-settings");

    // Check for the firebase-unavailable message (en-corporate:
    // "Network Cloud Sync Unavailable (Firebase error)")
    const firebaseMsg = enCorporate[I18nKeys.screen.settings.sync_unavailable_firebase];
    const errorText = await page.evaluate((msg) => {
      const el = Array.from(document.querySelectorAll("div")).find(d =>
        d.textContent?.includes(msg)
      );
      return el ? el.textContent : null;
    }, firebaseMsg);

    expect(errorText).toContain(firebaseMsg);

    // Check that the Cloud Sync section is still visible
    const isSectionVisible = await page.evaluate((headerText) => {
      const headers = Array.from(document.querySelectorAll("h3"));
      const accountHeader = headers.find(h => h.textContent === headerText);
      if (!accountHeader) return false;
      
      let current: HTMLElement | null = accountHeader;
      while (current) {
        if (window.getComputedStyle(current).display === "none") return false;
        current = current.parentElement;
      }
      return true;
    }, enCorporate[I18nKeys.screen.settings.cloud_sync_header]);

    expect(isSectionVisible).toBe(true);
    
    // Take screenshot for visual proof
    await page.setViewport({ width: 1024, height: 768 });
    await page.screenshot({ path: "screenshots/repro_cloud_sync_unavailable.png" });
  });

  it("should show 'Service Unavailable' when cloudSync service is missing entirely", async () => {
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForSelector("#screen-main-menu.title-splash-complete", { timeout: 10000 });

    await page.waitForSelector("#btn-menu-settings", { visible: true });

    // Mock missing cloudSync service entirely
    await page.evaluate(() => {
      const app = (window as any).GameAppInstance;
      if (app && app.registry) {
        app.registry.cloudSync = null;
      }
      if (app && app.settingsScreen) {
        (app.settingsScreen as any).cloudSync = null;
      }
    });

    await page.click("#btn-menu-settings");

    // Wait for settings screen
    await page.waitForSelector("#screen-settings");

    // Check for the service-missing message (en-corporate:
    // "Network Cloud Sync Unavailable")
    const unavailableMsg = enCorporate[I18nKeys.screen.settings.sync_unavailable];
    const errorText = await page.evaluate((msg) => {
      const el = Array.from(document.querySelectorAll("div")).find(d =>
        d.textContent === msg
      );
      return el ? el.textContent : null;
    }, unavailableMsg);

    expect(errorText).toBe(unavailableMsg);
    
    // Take screenshot for visual proof
    await page.setViewport({ width: 1024, height: 768 });
    await page.screenshot({ path: "screenshots/repro_cloud_sync_missing_service.png" });
  });
});
