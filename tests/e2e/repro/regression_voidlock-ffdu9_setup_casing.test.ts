import { describe, expect, test, beforeAll, afterAll } from "vitest";
import { getNewPage, closeBrowser } from "../utils/puppeteer";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enCorporate } from "@src/renderer/i18n/locales/en-corporate";

describe("Mission Setup Casing Repro (voidlock-ffdu9)", () => {
  let page: Page;

  beforeAll(async () => {
    page = await getNewPage();
    await page.setViewport({ width: 1024, height: 768 });
  });

  afterAll(async () => {
    await closeBrowser();
  });

  test("Mission setup context header should be Title Case", async () => {
    await page.goto(E2E_URL, { waitUntil: "networkidle0" });
    
    // Start a custom mission
    console.log("Navigating to Custom Mission Setup...");
    await page.waitForSelector("#btn-menu-custom", { visible: true });
    await page.click("#btn-menu-custom");
    
    await page.waitForSelector("#mission-setup-context", { visible: true });
    const contextText = await page.$eval("#mission-setup-context", (el) => el.textContent);
    console.log(`Context Header: "${contextText}"`);
    
    // Default locale is en-corporate; the regression under test is casing,
    // so assert the locale's actual Title Case string.
    expect(contextText).toBe(enCorporate[I18nKeys.mission.setup.custom_sim]);
    
    // Take screenshot
    await page.screenshot({ path: "screenshots/voidlock-ffdu9-mission-setup-fixed.png" });
  });
});
