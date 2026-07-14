import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getNewPage, closeBrowser } from "../utils/puppeteer";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";

describe("US_005: Mission HUD Tactical Layout", () => {
  let page: Page;

  beforeAll(async () => {
    page = await getNewPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
  });

  afterAll(async () => {
    await closeBrowser();
  });

  it("should display a clean, non-overlapping HUD with selected unit and correct CSS classes", async () => {
    page.on("console", (msg) => console.log(`[BROWSER] ${msg.text()}`));
    await page.setViewport({ width: 1024, height: 768 });
    await page.goto(E2E_URL);
    
    // Wait for App to be ready
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true, { timeout: 10000 });

    // 1. Navigate to Custom Mission
    await page.waitForSelector("#btn-menu-custom");
    await page.click("#btn-menu-custom");

    // 2. Launch directly (Setup -> Mission)
    await page.waitForSelector("#btn-launch-mission");
    await page.click("#btn-launch-mission");

    // 3. Deployment Phase
    await page.waitForSelector("#screen-mission");
    await page.waitForSelector("#btn-autofill-deployment", { visible: true });
    await page.click("#btn-autofill-deployment");
    
    // Wait for auto deploy and start button to enable
    await page.waitForSelector("#btn-start-mission:not([disabled])", { visible: true, timeout: 5000 });
    // Small delay to ensure it's fully enabled and not jumping
    await new Promise(r => setTimeout(r, 500));
    await page.evaluate(() => {
        const btn = document.getElementById("btn-start-mission");
        if (btn) btn.click();
    });

    // 4. Playing Phase
    // Wait for the command menu to prove the mission actually started
    await page.waitForSelector(".command-menu", { timeout: 10000 });
    
    await page.waitForSelector("#top-bar", { visible: true });
    await page.waitForSelector("#soldier-panel", { visible: true });
    await page.waitForSelector("#right-panel", { visible: true });

    try {
      // 5. Select the first unit in the soldier panel to show Actions
      await page.waitForSelector(".soldier-item", { timeout: 5000 });
      await page.evaluate(() => {
          const item = document.querySelector(".soldier-item") as HTMLElement;
          if (item) item.click();
      });
    } catch (err) {
      await page.screenshot({ path: "tests/e2e/__snapshots__/DEBUG_FAIL.png", fullPage: true });
      throw err;
    }

    // 6. Verify the right panel still has the base 'right-panel' class
    const rightPanelClassName = await page.$eval("#right-panel", (el) => el.className);
    expect(rightPanelClassName).toContain("right-panel");

    // 7. Verify Actions and Objectives are SEPARATE non-overlapping sections
    await page.waitForSelector(".command-menu", { visible: true });
    await page.waitForSelector(".objectives-status", { visible: true });

    const actionsRect = await page.$eval(".command-menu", (el) => {
        const rect = el.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, height: rect.height };
    });

    const objectivesRect = await page.$eval(".objectives-status", (el) => {
        const rect = el.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, height: rect.height };
    });

    // We expect them not to overlap vertically. Either actions is above objectives or vice versa.
    // Allow a small margin of error (e.g. 1px) due to subpixel rendering or borders.
    const isNonOverlapping = (actionsRect.bottom <= objectivesRect.top + 1) || (objectivesRect.bottom <= actionsRect.top + 1);
    // @ts-ignore
    expect(isNonOverlapping).toBe(true, `Elements overlap: Actions(bottom:${actionsRect.bottom}) vs Objectives(top:${objectivesRect.top})`);

    // 8. Save screenshot
    await page.screenshot({ path: "tests/e2e/__snapshots__/US_005_MissionHUD.png" });
  });
});
