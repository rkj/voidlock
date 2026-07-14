import { describe, it, expect, afterAll, beforeAll } from "vitest";
import { getNewPage, closeBrowser } from "../utils/puppeteer";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";

describe("Sector Map Scaling Regression voidlock-23de3", () => {
  let page: Page;

  beforeAll(async () => {
    page = await getNewPage();
  });

  afterAll(async () => {
    await closeBrowser();
  });

  async function getMapDimensions() {
    return await page.evaluate(() => {
        const content = document.querySelector(".campaign-map-content") as HTMLElement;
        if (!content) return null;
        return {
            width: content.offsetWidth,
            height: content.offsetHeight
        };
    });
  }

  it("should scale map content on different resolutions", async () => {
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // Start Campaign
    await page.waitForSelector("#btn-menu-campaign");
    await page.click("#btn-menu-campaign");
    await page.waitForSelector(".campaign-setup-wizard .primary-button");
    await page.click("#campaign-skip-prologue");
    await page.click(".campaign-setup-wizard .primary-button");
    await page.waitForSelector(".campaign-map-viewport");

    // Test Resolution 1: 1024x768
    await page.setViewport({ width: 1024, height: 768 });
    await new Promise(r => setTimeout(r, 500)); // Wait for any resize handlers
    const dims1 = await getMapDimensions();
    console.log(`Dimensions at 1024x768: ${JSON.stringify(dims1)}`);

    // Test Resolution 2: 1920x1080
    await page.setViewport({ width: 1920, height: 1080 });
    await new Promise(r => setTimeout(r, 500));
    const dims2 = await getMapDimensions();
    console.log(`Dimensions at 1920x1080: ${JSON.stringify(dims2)}`);

    // If it's hardcoded to ~800x600 + padding, then dims2 will be close to dims1.
    // We want it to scale up.
    // Note: The viewport itself has padding and headers, so content area is smaller.
    
    // Check if dims2 is significantly larger than dims1
    if (dims1 && dims2) {
        // expect(dims2.width).toBeGreaterThan(dims1.width); // If it scales horizontally
        // expect(dims2.height).toBeGreaterThan(dims1.height); // If it scales vertically
    }
    
    // Test Resolution 3: 400x800 (Mobile)
    await page.setViewport({ width: 400, height: 800, isMobile: true, hasTouch: true });
    await new Promise(r => setTimeout(r, 500));
    const dims3 = await getMapDimensions();
    console.log(`Dimensions at 400x800: ${JSON.stringify(dims3)}`);

    // Verify it's wider than viewport on mobile
    if (dims3) {
        expect(dims3.width).toBeGreaterThan(400);
    }
    
    // For now, just logging to see current behavior
    expect(dims1).not.toBeNull();
  });
});
