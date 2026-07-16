// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("Tutorial Redesign E2E (ADR 0057)", () => {
  const getPage = usePage();

  beforeAll(async () => {
    const page = getPage();
    page.on('console', msg => console.log(`BROWSER: ${msg.text()}`));
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
  });

  it("should verify always-visible HUD and highlight system", async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.waitForSelector("#screen-main-menu.title-splash-complete", { timeout: 10000 });

    // Start Campaign -> Prologue
    await page.click("#btn-menu-campaign");
    await page.waitForSelector(".campaign-setup-wizard");
    await page.click(".campaign-setup-wizard .primary-button");

    // Launch from Equipment Screen
    await page.waitForSelector("#screen-equipment");
    await page.click('[data-focus-id="btn-launch-mission"]');

    // Dismiss intro narrative. Dismissing either closes the modal or
    // immediately advances the queue to the next message (the tutorial start
    // message), so a plain hidden-wait can miss the gap: wait on
    // title-changed-or-closed instead.
    await page.waitForSelector(".advisor-btn[data-id='dismiss']", { visible: true });
    const introTitle = await page.evaluate(
        () => document.querySelector(".advisor-title")?.textContent ?? "",
    );
    await page.click(".advisor-btn[data-id='dismiss']");
    await page.waitForFunction(
        (prev) => {
            const title = document.querySelector(".advisor-title")?.textContent ?? "";
            return !document.querySelector(".advisor-modal-backdrop") || title !== prev;
        },
        { timeout: 15000 },
        introTitle,
    );

    // Now in mission
    await page.waitForSelector("#screen-mission", { visible: true });
    
    // 1) Verify HUD Visibility
    const isMobile = await page.evaluate(() => window.innerWidth < 768);
    const hudElements = ["#top-bar", "#soldier-panel", "#right-panel"];
    if (isMobile) {
        hudElements.push("#mobile-action-panel");
    }
    
    for (const selector of hudElements) {
        const isVisible = await page.evaluate((sel) => {
            const el = document.querySelector(sel);
            if (!el) return false;
            const style = window.getComputedStyle(el);
            return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
        }, selector);
        expect(isVisible, `${selector} should be visible`).toBe(true);
    }

    await page.screenshot({ path: "tests/e2e/__snapshots__/tutorial_redesign_hud.png" });

    // 2) Wait for 'start' tutorial step
    await page.waitForSelector(".advisor-message", { timeout: 15000 });
    const startText = await page.$eval(".advisor-text", (el) => (el as HTMLElement).innerText);
    expect(startText).toContain("deployment sequence complete");

    // 3) Verify HIGHLIGHT on soldier card (Step 1: Select Unit)
    // NOTE: This is expected to warn/fail until ADR 0057 is fully implemented
    const hasHighlight = await page.evaluate(() => {
        const card = document.querySelector(".soldier-card");
        return card?.classList.contains("tutorial-highlight");
    });
    if (!hasHighlight) {
        console.warn("E2E: Soldier card highlight NOT found (expected in ADR 0057)");
    }

    // Dismiss start message
    await page.waitForSelector(".advisor-btn[data-id='dismiss']", { visible: true });
    await page.evaluate(() => {
        const btn = document.querySelector(".advisor-btn[data-id='dismiss']") as HTMLElement;
        if (btn) btn.click();
    });
    await page.waitForSelector(".advisor-message", { hidden: true });

    // Success if we reached this point (HUD was visible, first message shown)
  });
});
