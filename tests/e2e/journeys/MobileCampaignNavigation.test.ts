import { describe, it, expect, afterAll, beforeAll } from "vitest";
import { getNewPage, closeBrowser } from "../utils/puppeteer";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enCorporate } from "@src/renderer/i18n/locales/en-corporate";

describe("Mobile Campaign Navigation", () => {
  let page: Page;

  beforeAll(async () => {
    page = await getNewPage();
    // Emulate mobile device
    await page.setViewport({ width: 400, height: 800, isMobile: true, hasTouch: true });
  });

  afterAll(async () => {
    await closeBrowser();
  });

  it("should display Main Menu button within viewport on mobile", async () => {
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // Start Campaign to get to Sector Map
    await page.waitForSelector("#btn-menu-campaign");
    await page.click("#btn-menu-campaign");

    // Click "Start Campaign" in Wizard
    const startBtnSelector = ".campaign-setup-wizard .primary-button";
    await page.waitForSelector(startBtnSelector);

    // Skip Tutorial Prologue to see all tabs
    await page.click("#campaign-skip-prologue");

    await page.click(startBtnSelector);

    // Wait for Campaign Shell
    await page.waitForSelector("#campaign-shell-top-bar");

    // Check Main Menu button visibility
    // The button text is "Main Menu"
    const mainMenuBtn = await page.evaluateHandle(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        return btns.find(b => b.textContent === "Main Menu");
    });
    
    // Check nav width
    const nav = await page.$(".shell-tabs");
    const navBox = await nav?.boundingBox();
    if (navBox) {
        console.log(`Nav box: x=${navBox.x}, y=${navBox.y}, w=${navBox.width}, h=${navBox.height}`);
        expect(navBox.width).toBeGreaterThan(50); // Should have some width
    }

    expect(mainMenuBtn).toBeTruthy();

    if (mainMenuBtn) {
        const box = await mainMenuBtn.boundingBox();
        expect(box).toBeTruthy();
        if (box) {
            console.log(`Main Menu Button box: x=${box.x}, y=${box.y}, w=${box.width}, h=${box.height}`);
            // Check if it is within 400px width
            expect(box.x + box.width).toBeLessThanOrEqual(400);
            expect(box.x).toBeGreaterThanOrEqual(0);
        }
    }
  });

  it("should allow accessing all tabs on mobile", async () => {
      // Check if tabs container exists
      const tabsContainer = await page.$(".shell-tabs");
      expect(tabsContainer).toBeTruthy();

      // Check if the settings tab ("Asset Terminal" in en-corporate) exists
      const settingsTabLabel = enCorporate[I18nKeys.hud.shell.terminal];
      const settingsTabExists = await page.evaluate((label) => {
          const btns = Array.from(document.querySelectorAll(".tab-button"));
          return btns.some(b => b.textContent === label);
      }, settingsTabLabel);
      expect(settingsTabExists).toBe(true);

      // Ensure we can click it (scrolling might be needed)
      // If it's off-screen, click might fail or scroll automatically.
      // We want to ensure it's accessible.
      await page.evaluate((label) => {
          const btns = Array.from(document.querySelectorAll(".tab-button"));
          const btn = btns.find(b => b.textContent === label) as HTMLElement;
          if (btn) btn.click();
      }, settingsTabLabel);

      // Verify we switched to Settings tab
      // The content area should change.
      // Or check active class on tab.
      const isActive = await page.evaluate((label) => {
          const btns = Array.from(document.querySelectorAll(".tab-button"));
          const btn = btns.find(b => b.textContent === label);
          return btn?.classList.contains("active");
      }, settingsTabLabel);
      expect(isActive).toBe(true);
  });
});
