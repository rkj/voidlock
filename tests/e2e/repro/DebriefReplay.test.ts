import { describe, it, expect, beforeAll } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("Debrief Replay E2E", () => {
  const getPage = usePage({ width: 1280, height: 720 });

  beforeAll(() => {
    getPage().on("console", msg => console.log("BROWSER:", msg.text()));
  });

  it("should play a replay on the debrief screen", async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.waitForSelector("#screen-main-menu.title-splash-complete", { timeout: 10000 });

    // 1. Start Custom Mission
    await page.click("#btn-menu-custom");
    await page.waitForSelector("#toggle-debug-overlay");
    
    // Explicitly enable debug overlay
    await page.evaluate(() => {
        const checkbox = document.getElementById("toggle-debug-overlay") as HTMLInputElement;
        if (checkbox) {
            checkbox.checked = true;
            checkbox.dispatchEvent(new Event("change"));
        }
        // Also ensure it is saved in MissionSetupManager
        const app = (window as any).GameAppInstance;
        if (app && app.registry && app.registry.missionSetupManager) {
            app.registry.missionSetupManager.debugOverlayEnabled = true;
            app.registry.missionSetupManager.saveCurrentConfig();
        }
    });

    await page.waitForSelector("#btn-goto-equipment");
    await page.click("#btn-goto-equipment");

    // 2. Confirm Squad and Launch
    await page.waitForSelector(".equipment-screen");
    const [confirmBtn] = await page.$$('button[data-focus-id="btn-back"]');
    await confirmBtn.evaluate((b) => (b as HTMLElement).click());

    // 2.5 Click Launch Mission on Setup screen
    await page.waitForSelector("#btn-launch-mission");
    await page.click("#btn-launch-mission");

    // 3. Wait for game to start (Deployment Phase)
    await page.waitForSelector("#game-canvas");
    
    // 3.5 Handle Deployment
    await page.waitForSelector("#btn-autofill-deployment");
    await page.click("#btn-autofill-deployment");
    await page.click("#btn-start-mission");

    // Explicitly enable debug overlay via GameClient once mission is playing
    await page.evaluate(() => {
        const app = (window as any).GameAppInstance;
        if (app && app.registry && app.registry.gameClient) {
            app.registry.gameClient.toggleDebugOverlay(true);
        }
    });

    // Wait for mission to actually start playing
    await page.waitForFunction(() => {
      const app = (window as any).GameAppInstance;
      return app?.registry?.missionRunner?.getCurrentGameState()?.status === "Playing";
    }, { timeout: 15000 });

    // 4. Force Win via Debug
    await page.waitForSelector("#btn-force-win", { timeout: 15000 });
    await page.click("#btn-force-win");

    // 5. Wait for Debrief Screen
    await page.waitForSelector(".debrief-screen", { visible: true, timeout: 15000 });

    // 5. Verify Split Layout
    const debriefContainer = await page.$(".debrief-container");
    expect(debriefContainer).not.toBeNull();

    const summary = await page.$(".debrief-summary");
    expect(summary).not.toBeNull();

    const replayViewport = await page.$(".debrief-replay-viewport");
    expect(replayViewport).not.toBeNull();

    // 6. Verify Canvas exists and has size
    const canvas = await page.$(".debrief-replay-canvas-container canvas");
    expect(canvas).not.toBeNull();

    const canvasBox = await canvas?.boundingBox();
    expect(canvasBox?.width).toBeGreaterThan(0);
    expect(canvasBox?.height).toBeGreaterThan(0);

    // 7. Verify Playback Controls
    const playbackBtn = await page.$(".replay-btn");
    expect(playbackBtn).not.toBeNull();

    const speedBtns = await page.$$(".replay-speed-btn");
    expect(speedBtns.length).toBe(4);

    // 8. Wait for the replay to progress (progress bar fill gets a width)
    await page.waitForFunction(() => {
      const fill = document.querySelector(".replay-progress-fill") as HTMLElement | null;
      return !!fill && fill.style.width !== "" && fill.style.width !== "0%";
    }, { timeout: 15000 });
    await page.screenshot({ path: "tests/e2e/__snapshots__/debrief_replay_progress.png" });

    // 9. Check if progress bar has width
    const progressFill = await page.$(".replay-progress-fill");
    const progressWidth = await page.evaluate(
      (el) => (el as HTMLElement).style.width,
      progressFill,
    );
    console.log("Replay progress width:", progressWidth);
  }, 90000);
});
