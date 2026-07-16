import { describe, it, expect } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("Mobile Touch Scroll Repro", () => {
  const getPage = usePage({ width: 400, height: 800, isMobile: true, hasTouch: true });

  it("should allow touch scrolling on New Expedition screen", async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    await page.waitForSelector("#btn-menu-campaign");
    await page.click("#btn-menu-campaign");

    await page.waitForSelector(".campaign-setup-wizard");
    
    // Expand advanced settings
    await page.evaluate(() => {
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.includes('Show Advanced Settings'));
        if (btn) btn.click();
    });

    await new Promise(r => setTimeout(r, 500));

    const initialScrollTop = await page.evaluate(() => {
        const scrollContainer = document.querySelector(".campaign-setup-wizard div.overflow-y-auto");
        return scrollContainer?.scrollTop || 0;
    });

    // Perform touch scroll
    const scrollContainer = await page.$(".campaign-setup-wizard div.overflow-y-auto");
    const box = await scrollContainer?.boundingBox();
    if (box) {
      const centerX = box.x + box.width / 2;
      const centerY = box.y + box.height / 2;

      await page.touchscreen.touchStart(centerX, centerY + 100);
      await page.touchscreen.touchMove(centerX, centerY - 100);
      await page.touchscreen.touchEnd();
    }

    // Wait for the swipe to actually scroll the container
    await page.waitForFunction(
      (prev) => {
        const sc = document.querySelector(".campaign-setup-wizard div.overflow-y-auto");
        return (sc?.scrollTop || 0) > prev;
      },
      {},
      initialScrollTop,
    );

    const finalScrollTop = await page.evaluate(() => {
        const scrollContainer = document.querySelector(".campaign-setup-wizard div.overflow-y-auto");
        return scrollContainer?.scrollTop || 0;
    });

    console.log(`Initial: ${initialScrollTop}, Final: ${finalScrollTop}`);
    expect(finalScrollTop).toBeGreaterThan(initialScrollTop);
  });
});
