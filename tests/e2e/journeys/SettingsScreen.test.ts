import { describe, it, expect, afterAll, beforeAll } from "vitest";
import { getNewPage, closeBrowser } from "../utils/puppeteer";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enCorporate } from "@src/renderer/i18n/locales/en-corporate";

describe("Settings Screen E2E Verification", () => {
  let page: Page;

  beforeAll(async () => {
    page = await getNewPage();
    await page.setViewport({ width: 1024, height: 768 });
  });

  afterAll(async () => {
    await closeBrowser();
  });

  it("should display Developer Options and Data Management in Settings screen", async () => {
    await page.goto(E2E_URL);

    // 1. Navigate to Settings
    await page.waitForSelector("#btn-menu-settings");
    await page.click("#btn-menu-settings");

    // 2. Wait for Settings screen
    await page.waitForSelector("#screen-settings");

    // 3. Verify presence of Developer Options header ("Engineering Overrides" in en-corporate)
    const devHeaderLabel = enCorporate[I18nKeys.screen.settings.developer_options];
    const hasDevHeader = await page.evaluate((label) => {
      const headers = Array.from(document.querySelectorAll("h3"));
      return headers.some((h) => h.textContent === label);
    }, devHeaderLabel);
    expect(hasDevHeader).toBe(true);

    // 4. Verify log level select
    const hasLogSelect = await page.evaluate(() => {
      return !!document.querySelector("#settings-log-level");
    });
    expect(hasLogSelect).toBe(true);

    // 5. Verify presence of Data Management header ("Core Data Management" in en-corporate)
    const dataHeaderLabel = enCorporate[I18nKeys.screen.settings.data_management];
    const hasDataHeader = await page.evaluate((label) => {
      const headers = Array.from(document.querySelectorAll("h3"));
      return headers.some((h) => h.textContent === label);
    }, dataHeaderLabel);
    expect(hasDataHeader).toBe(true);

    // 6. Verify reset button exists ("Purge Local Node" in en-corporate)
    const resetBtnLabel = enCorporate[I18nKeys.screen.settings.reset_btn];
    const hasResetBtn = await page.evaluate((label) => {
      const buttons = Array.from(document.querySelectorAll("button"));
      return buttons.some((b) => b.textContent === label);
    }, resetBtnLabel);
    expect(hasResetBtn).toBe(true);

    // 7. Take a screenshot for visual confirmation
    await page.screenshot({
      path: "settings_verification.png",
    });
  });
});
