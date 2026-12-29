import { describe, it, beforeAll } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("US_008: Debrief Screen", () => {
  const getPage = usePage();

  beforeAll(async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.goto(E2E_URL);
  });

  it("should capture Debrief screen after mission victory", async () => {
    const page = getPage();
    await page.setViewport({ width: 1024, height: 768 });
    
    // Wait for App to be ready
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true, { timeout: 15000 });

    // 1. Start a Custom Mission (fastest way to mission)
    await page.waitForSelector("#btn-menu-custom");
    await page.click("#btn-menu-custom");
    
    await page.waitForSelector("#btn-launch-mission");
    await page.click("#btn-launch-mission");

    // 2. Wait for Mission Screen and Deployment
    await page.waitForSelector("#screen-mission");
    await page.waitForSelector("#btn-autofill-deployment");
    await page.click("#btn-autofill-deployment");
    
    await page.waitForSelector("#btn-start-mission:not([disabled])", { visible: true });
    await page.click("#btn-start-mission");
    await page.waitForFunction(() =>
      window.GameAppInstance?.registry.missionRunner.getCurrentGameState()?.status === "Playing",
    );

    // Force victory only after the worker has acknowledged mission start.
    await page.evaluate(() => {
      window.GameAppInstance?.registry.gameClient.forceWin();
    });

    await page.waitForSelector(
      "#screen-debrief button[data-action='debrief-return']",
      { visible: true },
    );
    await page.screenshot({ path: "tests/e2e/__snapshots__/us008_debrief_victory.png" });
  });
});
