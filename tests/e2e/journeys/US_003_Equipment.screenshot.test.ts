import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getNewPage, closeBrowser } from "../utils/puppeteer";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";

describe("US_003: Equipment Screen and Armory", () => {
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

  it("should capture Equipment Screen with armory and weapon stats", async () => {
    await page.setViewport({ width: 1024, height: 768 });
    
    // Wait for App to be ready
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true, { timeout: 15000 });

    // 1. Start a New Campaign (not skipping prologue, but we need to get to equipment)
    // Actually, to see the FULL armory we should skip prologue or go to a later node.
    // Let's skip prologue for US_003 to ensure Armory is NOT locked.
    await page.waitForSelector("#btn-menu-campaign");
    await page.click("#btn-menu-campaign");
    
    await page.waitForSelector("#campaign-skip-prologue");
    await page.evaluate(() => {
        (document.getElementById("campaign-skip-prologue") as HTMLInputElement).checked = true;
    });
    
    await page.click("[data-focus-id='btn-start-campaign']");

    // 2. We should be on Sector Map now. Select first node.
    console.log("Waiting for Sector Map...");
    try {
        await page.waitForSelector(".campaign-node.accessible", { timeout: 15000 });
        await page.click(".campaign-node.accessible");
    } catch (err) {
        const html = await page.content();
        console.log("HTML on Sector Map failure:", html.substring(0, 2000));
        await page.screenshot({ path: "tests/e2e/__snapshots__/FAIL_SECTOR_MAP.png" });
        throw err;
    }

    // 3. Wait for Equipment Screen
    await page.waitForSelector(".equipment-screen");
    
    // 4. Capture Equipment Screen (Overview)
    await page.screenshot({ path: "tests/e2e/__snapshots__/us003_equipment_overview.png" });

    // 5. Select a soldier to show equipment details and armory
    await page.waitForSelector(".soldier-item");
    await page.click(".soldier-item");

    // 6. Capture Detailed Armory and Paper Doll
    await page.screenshot({ path: "tests/e2e/__snapshots__/us003_armory_details.png" });
  });
});
