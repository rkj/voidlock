import { describe, it, expect, beforeAll } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("Mobile Drawers", () => {
  // Mobile viewport
  const getPage = usePage({ width: 375, height: 667, isMobile: true, hasTouch: true });

  beforeAll(async () => {
    const page = getPage();
    await page.goto(`${E2E_URL}/#main-menu`);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    
    // Wait for splash to finish
    await page.waitForSelector("#screen-main-menu.title-splash-complete", { timeout: 10000 });
    
    // Go to a custom mission
    await page.waitForSelector("#btn-menu-custom", { visible: true });
    await page.click("#btn-menu-custom");
    
    await page.waitForSelector("#btn-launch-mission", { visible: true });
    await page.click("#btn-launch-mission");
    
    // Mission Deployment
    await page.waitForSelector(".deployment-summary", { visible: true });
    await page.waitForSelector("#btn-autofill-deployment", { visible: true });
    await page.click("#btn-autofill-deployment");
    await page.waitForSelector("#btn-start-mission:not(.disabled)", { visible: true });
    await page.click("#btn-start-mission");

    // Launch mission
    await page.waitForSelector("#screen-mission", { visible: true });
    await page.waitForSelector("#btn-toggle-squad", { visible: true });
    // Wait until the mission is actually running instead of a fixed settle delay
    await page.waitForFunction(() => {
        const app = (window as any).GameAppInstance;
        return app?.registry?.missionRunner?.getCurrentGameState()?.status === "Playing";
    }, { timeout: 10000 });
  }, 40000);

  it("should verify all mobile drawer behaviors in sequence", async () => {
    const page = getPage();
    const clickToggle = async (selector: string) => {
        await page.waitForSelector(selector, { visible: true });
        await page.evaluate((sel) => {
            const btn = document.querySelector(sel) as HTMLElement;
            if (btn) btn.click();
        }, selector);
    };

    const waitForDrawer = async (id: string, open: boolean) => {
      await page.waitForFunction((drawerId, shouldBeOpen) => {
        const drawer = document.getElementById(drawerId);
        const screen = document.getElementById("screen-mission");
        if (!drawer || !screen) return false;
        const style = getComputedStyle(drawer);
        const frame = screen.getBoundingClientRect();
        const box = drawer.getBoundingClientRect();
        const visible = style.visibility !== "hidden" && style.display !== "none" &&
          box.right > frame.left && box.left < frame.right;
        return shouldBeOpen
          ? visible && style.opacity === "1" && box.left >= frame.left && box.right <= frame.right
          : !visible;
      }, { timeout: 5000 }, id, open);
    };

    // 1. Both drawers start closed.
    await page.waitForSelector("#btn-toggle-squad", { visible: true });
    await page.waitForSelector("#btn-toggle-right", { visible: true });
    await waitForDrawer("soldier-panel", false);
    await waitForDrawer("right-panel", false);

    // 2. Toggle the squad drawer.
    await clickToggle("#btn-toggle-squad");
    await waitForDrawer("soldier-panel", true);
    await clickToggle("#btn-toggle-squad");
    await waitForDrawer("soldier-panel", false);

    // 3. Toggle the objectives drawer.
    await clickToggle("#btn-toggle-right");
    await waitForDrawer("right-panel", true);
    await clickToggle("#btn-toggle-right");
    await waitForDrawer("right-panel", false);

    // 4. Opening Targets closes the squad drawer.
    await clickToggle("#btn-toggle-squad");
    await waitForDrawer("soldier-panel", true);
    await clickToggle("#btn-toggle-right");
    await waitForDrawer("right-panel", true);
    await waitForDrawer("soldier-panel", false);

    // 5. Touch the map outside the open drawer.
    const spot = await page.$eval("#game-container", (map) => {
      const box = map.getBoundingClientRect();
      const x = box.left + 12;
      const y = box.top + box.height / 2;
      return { x, y, isMap: map.contains(document.elementFromPoint(x, y)) };
    });
    expect(spot.isMap).toBe(true);
    await page.touchscreen.tap(spot.x, spot.y);
    await waitForDrawer("right-panel", false);
    await waitForDrawer("soldier-panel", false);

    // 6. should be able to change speed via mobile mission controls
    await clickToggle("#btn-toggle-right");
    await waitForDrawer("right-panel", true);

    const speedValue = await page.$eval("#speed-value", el => el.textContent);

    await page.evaluate(() => {
      const slider = document.querySelector(".mobile-speed-slider") as HTMLInputElement;
      if (slider) {
        slider.value = "100";
        slider.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });

    // Wait for the mobile speed label to reflect the slider change
    await page.waitForFunction(
      (oldValue: string | null) =>
        document.querySelector(".mobile-speed-value")?.textContent !== oldValue,
      { timeout: 5000 },
      speedValue,
    );
    const mobileSpeedValue = await page.$eval(".mobile-speed-value", el => el.textContent);
    expect(mobileSpeedValue).not.toBe(speedValue);
    await page.screenshot({ path: "screenshots/mobile_speed_sync_playing.png" });

    // 7. should not have Top Bar overflow on mobile
    await page.waitForSelector("#top-bar", { visible: true });
    const topBar = await page.$("#top-bar");
    const topBarBox = await topBar?.boundingBox();
    if (topBarBox) {
        expect(topBarBox.width).toBeLessThanOrEqual(375.5);
    }

    // 8. should be able to abort mission via mobile controls
    await page.evaluate(() => {
        const btn = document.querySelector(".mobile-abort-button") as HTMLElement;
        if (btn) btn.click();
    });
    
    await page.waitForSelector(".modal-window", { visible: true, timeout: 5000 });
    await page.evaluate(() => {
        const btn = document.querySelector(".modal-window .primary-button") as HTMLElement;
        if (btn) btn.click();
    });
    
    await page.waitForSelector("#screen-debrief", { visible: true });
    expect(page.url()).toContain("debrief");
  }, 120000);
});
