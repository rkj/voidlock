import { describe, it, expect } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("Mobile Sector Map Scroll Repro", () => {
  // Emulate mobile device
  const getPage = usePage({ width: 400, height: 800, isMobile: true, hasTouch: true });

  it("should allow touch scrolling on Sector Map", async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // Start Campaign to get to Sector Map
    await page.waitForSelector("#btn-menu-campaign");
    await page.click("#btn-menu-campaign");

    // Click "Start Campaign" in Wizard
    const startBtnSelector = ".campaign-setup-wizard .primary-button";
    await page.waitForSelector(startBtnSelector);

    // Skip Prologue to ensure we land on Sector Map
    await page.click("#campaign-skip-prologue");

    await page.click(startBtnSelector);

    // Wait for Sector Map
    await page.waitForSelector(".campaign-map-viewport");
    
    // On mobile the map is sized to force HORIZONTAL scrolling (rank spacing
    // x rank count exceeds the viewport width); vertically it fits, so the
    // scrollable axis is X. Swipe left to scroll right.
    const initialScrollLeft = await page.evaluate(() => {
        const viewport = document.querySelector(".campaign-map-viewport");
        return viewport?.scrollLeft || 0;
    });

    console.log(`Initial ScrollLeft: ${initialScrollLeft}`);

    const viewport = await page.$(".campaign-map-viewport");
    const box = await viewport?.boundingBox();
    if (box) {
      const centerX = box.x + box.width / 2;
      const centerY = box.y + box.height / 2;

      // Swipe left
      await page.touchscreen.touchStart(centerX + 150, centerY);
      await page.touchscreen.touchMove(centerX - 150, centerY);
      await page.touchscreen.touchEnd();
    }

    // Wait (bounded) for the swipe to change the scroll position; fall through on
    // timeout so the assertion below reports the actual scroll values.
    await page.waitForFunction(
      (prev) => {
        const vp = document.querySelector(".campaign-map-viewport");
        return (vp?.scrollLeft || 0) !== prev;
      },
      { timeout: 5000 },
      initialScrollLeft,
    ).catch(() => { /* no scroll observed; assert below */ });

    const finalScrollLeft = await page.evaluate(() => {
        const viewport = document.querySelector(".campaign-map-viewport");
        return viewport?.scrollLeft || 0;
    });

    console.log(`Final ScrollLeft: ${finalScrollLeft}`);

    expect(finalScrollLeft).not.toBe(initialScrollLeft);
  });
});
