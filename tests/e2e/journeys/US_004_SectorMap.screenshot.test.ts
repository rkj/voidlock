import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getNewPage, closeBrowser } from "../utils/puppeteer";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";

describe("US_004: Sector Map", () => {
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

  it("should capture Sector Map with nodes and selection info", async () => {
    await page.setViewport({ width: 1024, height: 768 });
    
    // Wait for App to be ready
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true, { timeout: 15000 });

    // 1. Start a New Campaign (skipping prologue to see the map)
    await page.waitForSelector("#btn-menu-campaign");
    await page.click("#btn-menu-campaign");
    
    await page.waitForSelector("#campaign-skip-prologue");
    await page.evaluate(() => {
        (document.getElementById("campaign-skip-prologue") as HTMLInputElement).checked = true;
    });
    
    await page.click("[data-focus-id='btn-start-campaign']");

    // 2. Wait for Sector Map
    await page.waitForSelector(".campaign-screen");
    
    // 3. Capture Sector Map (Overview)
    await page.screenshot({ path: "tests/e2e/__snapshots__/us004_sector_map_overview.png" });

    // 4. Select a node to show mission info (it should already have some focus or we click)
    await page.waitForSelector(".campaign-node.accessible");
    await page.click(".campaign-node.accessible");

    // 5. Capture Sector Map with selected node info
    await page.screenshot({ path: "tests/e2e/__snapshots__/us004_sector_map_selected.png" });
  });
});
