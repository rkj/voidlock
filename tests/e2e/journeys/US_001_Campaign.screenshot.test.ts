import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getNewPage, closeBrowser } from "../utils/puppeteer";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";

describe("US_001: Main Menu and Campaign Setup", () => {
  let page: Page;

  beforeAll(async () => {
    page = await getNewPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
  });

  afterAll(async () => {
    await closeBrowser();
  });

  it("should capture Main Menu and Campaign Setup with difficulty logic", async () => {
    await page.setViewport({ width: 1024, height: 768 });
    await page.goto(E2E_URL);
    
    // Wait for App to be ready
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true, { timeout: 15000 });

    // 1. Capture Main Menu
    await page.waitForSelector("#btn-menu-campaign");
    await page.screenshot({ path: "tests/e2e/__snapshots__/us001_main_menu.png" });

    // 2. Navigate to New Campaign
    await page.click("#btn-menu-campaign");
    await page.waitForSelector(".difficulty-cards-container");
    
    // 3. Capture Campaign Setup (Initial state)
    await page.screenshot({ path: "tests/e2e/__snapshots__/us001_campaign_setup.png" });

    // 4. Select Ironman (Extreme) difficulty
    // Find the card with text "Ironman"
    await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll(".difficulty-card"));
        const ironmanCard = cards.find(c => c.textContent?.includes("Ironman")) as HTMLElement;
        if (ironmanCard) ironmanCard.click();
    });

    // 5. Verify Tactical Pause is DISABLED and UNCHECKED for Ironman
    const pauseState = await page.evaluate(() => {
        const pauseCheck = document.getElementById("campaign-tactical-pause") as HTMLInputElement;
        return {
            checked: pauseCheck.checked,
            disabled: pauseCheck.disabled
        };
    });

    expect(pauseState.checked).toBe(false);
    expect(pauseState.disabled).toBe(true);

    // 6. Capture Ironman state
    await page.screenshot({ path: "tests/e2e/__snapshots__/us001_ironman_selected.png" });
  });
});
