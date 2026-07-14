import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getNewPage, closeBrowser } from "../utils/puppeteer";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";

describe("US_002: Ready Room and Roster", () => {
  let page: Page;

  beforeAll(async () => {
    page = await getNewPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
  });

  afterAll(async () => {
    await closeBrowser();
  });

  it("should capture Ready Room with soldier list and details panel", async () => {
    await page.setViewport({ width: 1024, height: 768 });
    await page.goto(E2E_URL);
    
    // Wait for App to be ready
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true, { timeout: 15000 });

    // 1. Navigate to Custom Mission (Ready Room equivalent for Custom)
    await page.waitForSelector("#btn-menu-custom");
    await page.click("#btn-menu-custom");

    // 2. Wait for Mission Setup / Squad Builder
    await page.waitForSelector(".squad-builder-container");
    
    // 3. Capture Initial Ready Room / Roster state
    await page.screenshot({ path: "tests/e2e/__snapshots__/us002_ready_room.png" });

    // 4. Select a soldier slot or soldier to show details
    // In SquadBuilder, clicking a soldier card or empty slot
    await page.waitForSelector(".soldier-card");
    await page.click(".soldier-card");

    // 5. Capture Soldier Details
    // Details panel should be visible now
    await page.screenshot({ path: "tests/e2e/__snapshots__/us002_soldier_details.png" });
  });
});
