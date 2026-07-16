import { describe, it, expect, beforeAll } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("US_010: Campaign End Screens", () => {
  const getPage = usePage();

  beforeAll(async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.goto(E2E_URL);
  });

  it("should capture Campaign Victory and Defeat screens", async () => {
    const page = getPage();
    await page.setViewport({ width: 1024, height: 768 });
    
    // Wait for App to be ready
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true, { timeout: 15000 });

    // 1. Trigger Victory Screen
    console.log("Triggering Victory screen via localStorage...");
    await page.evaluate(() => {
        const app = (window as any).GameAppInstance;
        const manager = app.registry.campaignManager;
        manager.startNewCampaign(12345, "Clone");
        const state = manager.getState();
        state.status = "Victory";
        localStorage.setItem("voidlock_campaign_v1", JSON.stringify(state));
    });
    
    await page.goto(E2E_URL);
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true, { timeout: 15000 });
    
    // The App should auto-detect Victory status and show the screen on campaign tab
    await page.evaluate(() => {
        (window as any).GameAppInstance.registry.navigationOrchestrator.switchScreen("campaign", true);
    });

    await page.waitForSelector(".campaign-screen", { timeout: 10000 });
    // Victory state renders a dedicated summary button (CampaignScreen.render).
    // Presence only: the shell keeps the tab content ancestor hidden, so the
    // button never becomes "visible" to puppeteer.
    await page.waitForSelector("#btn-victory-summary", { timeout: 10000 });
    await page.screenshot({ path: "tests/e2e/__snapshots__/us010_campaign_victory.png" });

    // 2. Trigger Defeat Screen
    console.log("Triggering Defeat screen via localStorage...");
    await page.evaluate(() => {
        const stateStr = localStorage.getItem("voidlock_campaign_v1");
        if (stateStr) {
            const state = JSON.parse(stateStr);
            state.status = "Defeat";
            localStorage.setItem("voidlock_campaign_v1", JSON.stringify(state));
        }
    });

    await page.goto(E2E_URL);
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true, { timeout: 15000 });
    
    await page.evaluate(() => {
        (window as any).GameAppInstance.registry.navigationOrchestrator.switchScreen("campaign", true);
    });

    // Defeat state renders a dedicated summary button (CampaignScreen.render); presence only (see above)
    await page.waitForSelector("#btn-defeat-summary", { timeout: 10000 });
    await page.screenshot({ path: "tests/e2e/__snapshots__/us010_campaign_defeat.png" });
  });
});
