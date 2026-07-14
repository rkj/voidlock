import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getNewPage, closeBrowser } from "../utils/puppeteer";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";

describe("US_008: Debrief Screen", () => {
  let page: Page;

  beforeAll(async () => {
    page = await getNewPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.goto(E2E_URL);
  });

  afterAll(async () => {
    await closeBrowser();
  });

  it("should capture Debrief screen after mission victory", async () => {
    await page.setViewport({ width: 1024, height: 768 });
    
    // Wait for App to be ready
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true, { timeout: 15000 });

    // 1. Start a Custom Mission (fastest way to mission)
    await page.waitForSelector("#btn-menu-custom");
    await page.click("#btn-menu-custom");
    
    await page.waitForSelector("#btn-launch-mission");
    await page.click("#btn-launch-mission");

    // 2. Wait for Mission Screen and Deployment
    await page.waitForSelector("#screen-mission");
    await page.waitForSelector("#btn-autofill-deployment");
    await page.click("#btn-autofill-deployment");
    
    await page.waitForSelector("#btn-start-mission:not([disabled])");
    await new Promise(r => setTimeout(r, 500));
    await page.click("#btn-start-mission");

    // 3. Force Win using direct command
    console.log("Triggering Force Win via direct command...");
    await page.evaluate(() => {
        // Find GameClient and send debug command
        const app = (window as any).GameAppInstance;
        if (app && app.gameClient) {
            app.gameClient.applyCommand({
                type: "DEBUG_FORCE_WIN",
                unitIds: []
            });
        }
    });

    // 4. Wait for Debrief Screen
    console.log("Waiting for .debrief-screen...");
    await page.waitForSelector(".debrief-screen", { timeout: 15000 });
    
    // 5. Capture Debrief Screen
    // Ensure data has loaded
    await new Promise(r => setTimeout(r, 2000));
    await page.screenshot({ path: "tests/e2e/__snapshots__/us008_debrief_victory.png" });
  });
});
