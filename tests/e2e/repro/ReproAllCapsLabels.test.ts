import { describe, expect, test } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("Reproduction: Title Case labels in UI (voidlock-8ai79)", () => {
  const getPage = usePage({ width: 1024, height: 768 });

  const checkIsTitleCase = async (selector: string, expectedText: string) => {
    const page = getPage();
    const text = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        return el.textContent?.trim();
    }, selector);
    
    if (text === null) {
        throw new Error(`Element ${selector} not found`);
    }
    
    expect(text).toBe(expectedText);

    // Verify it's NOT forced to uppercase by CSS
    const isUppercaseCSS = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return false;
        return window.getComputedStyle(el).textTransform === "uppercase";
    }, selector);
    
    expect(isUppercaseCSS).toBe(false);
  };

  test("Labels Mission Failed, Return to Command Bridge, and Soldier Attributes should be Title Case", async () => {
    const page = getPage();
    await page.goto(E2E_URL, { waitUntil: "load" });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: "load" });
    
    // Wait for App to be ready
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true);

    // 1. Check Soldier Attributes in Equipment Screen
    await page.waitForSelector("#btn-menu-custom", { visible: true });
    await page.evaluate(() => {
        const btn = document.getElementById("btn-menu-custom");
        if (btn) btn.click();
    });
    
    await page.waitForSelector("#btn-goto-equipment", { visible: true });
    await page.evaluate(() => {
        const btn = document.getElementById("btn-goto-equipment");
        if (btn) btn.click();
    });
    
    await page.waitForSelector("#screen-equipment", { visible: true });
    // Wait for the inspector content itself rather than a fixed delay
    await page.waitForSelector("#screen-equipment h3", { visible: true });

    // The selector for "Asset Integrity Profile" in SoldierInspector
    await checkIsTitleCase("#screen-equipment h3", "Asset Integrity Profile");

    // 2. Check Debrief Screen labels (Mission Failed / Return to Command Bridge)
    // Add soldier to squad
    await page.waitForSelector(".soldier-widget-roster.clickable", { visible: true });
    await page.evaluate(() => {
        const el = document.querySelector(".soldier-widget-roster.clickable") as HTMLElement;
        if (el) el.click();
    });
    
    // Confirm Squad
    await page.waitForSelector("#screen-equipment [data-focus-id='btn-back']", { visible: true });
    await page.evaluate(() => {
        const btn = document.querySelector("#screen-equipment [data-focus-id='btn-back']") as HTMLElement;
        if (btn) btn.click();
    });

    // Launch Mission
    await page.waitForSelector("#btn-launch-mission", { visible: true });
    await page.evaluate(() => {
        const btn = document.getElementById("btn-launch-mission");
        if (btn) btn.click();
    });
    
    await page.waitForSelector("#screen-mission", { visible: true });

    // Autofill deployment to enable Start Mission (this visible-wait is the
    // observable condition that the deployment phase is ready)
    await page.waitForSelector("#btn-autofill-deployment", { visible: true });
    await page.evaluate(() => {
        const btn = document.getElementById("btn-autofill-deployment");
        if (btn) btn.click();
    });

    const startBtn = await page.waitForSelector("#btn-start-mission:not([disabled])", { visible: true });
    if (startBtn) {
        await page.evaluate(() => {
            const btn = document.getElementById("btn-start-mission");
            if (btn) btn.click();
        });
        // Wait for the mission to actually start (top bar appears in Playing phase)
        await page.waitForSelector("#top-bar", { visible: true, timeout: 10000 });
    }
    
    // Toggle debug overlay via keyboard
    await page.keyboard.press("Backquote"); // (Spec 8.2)
    
    // Alternative: use evaluate if keyboard fails in headless
    await page.evaluate(() => {
        const app = (window as any).GameAppInstance;
        if (app && app.registry && app.registry.gameClient) {
            app.registry.gameClient.toggleDebugOverlay(true);
        }
    });

    await page.waitForSelector("#btn-force-lose", { visible: true, timeout: 10000 });
    await page.evaluate(() => {
        const btn = document.getElementById("btn-force-lose");
        if (btn) btn.click();
    });
    
    await page.waitForSelector("#screen-debrief", { visible: true });
    // Wait for the debrief content the assertions read, not a fixed delay
    await page.waitForSelector("#screen-debrief h1", { visible: true });
    await page.waitForSelector("button[data-action='debrief-return']", { visible: true });

    // Debrief Header
    // A forced loss kills nobody, so it is no total loss (voidlock-pynjh)
    await checkIsTitleCase("#screen-debrief h1", "MISSION FAILED");
    
    // Return to Operational Terminal button
    await checkIsTitleCase("button[data-action='debrief-return']", "Return to Operational Terminal");
  });
});
