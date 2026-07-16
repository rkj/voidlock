import { describe, it, expect, beforeAll } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("Tutorial Speed Interaction Regression (voidlock-bo1d4)", () => {
  const getPage = usePage({ width: 1024, height: 768 });

  beforeAll(async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
  });

  it("should allow interacting with pause button during tutorial", async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    
    // 1. Start Campaign
    console.log("Starting Campaign...");
    await page.waitForSelector("#btn-menu-campaign");
    await page.click("#btn-menu-campaign");
    
    // 2. Wizard
    console.log("In Wizard...");
    const startBtn = await page.waitForSelector('[data-focus-id="btn-start-campaign"]');
    await page.evaluate((el) => (el as HTMLElement).click(), startBtn);

    // 3. Check if we are in Sector Map or directly in Equipment
    console.log("Waiting for next screen...");
    await page.waitForSelector('.campaign-node.accessible, [data-focus-id="btn-launch-mission"]');
    let url = page.url();
    console.log("Current URL:", url);

    if (url.includes("#campaign")) {
        console.log("In Sector Map. Selecting first node...");
        const node = await page.waitForSelector(".campaign-node.accessible");
        await page.evaluate((el) => (el as HTMLElement).click(), node);
    }

    // 4. Equipment Screen
    console.log("In Equipment Screen...");
    const launchBtnSelector = '[data-focus-id="btn-launch-mission"]:not([disabled])';
    await page.waitForSelector(launchBtnSelector, { timeout: 10000 });
    const launchBtn = await page.$(launchBtnSelector);
    
    console.log("Launching Mission...");
    await page.evaluate((el) => (el as HTMLElement).click(), launchBtn!);

    // 5. Advisor intro
    console.log("Waiting for Advisor intro...");
    const dismissBtnSelector = ".advisor-btn[data-id='dismiss']";
    await page.waitForSelector(dismissBtnSelector, { timeout: 15000 });
    console.log("Dismissing Advisor intro.");
    await page.evaluate((el) => (el as HTMLElement).click(), await page.$(dismissBtnSelector));

    // 6. Wait for Mission Screen
    console.log("Waiting for Mission Screen...");
    await page.waitForSelector("#screen-mission", { visible: true, timeout: 15000 });
    
    // In Prologue, deployment is skipped automatically
    console.log("In Prologue, skipping deployment steps.");

    // 7. Mission starts. Tutorial message (OPERATOR NOTICE) appears.
    console.log("Waiting for Advisor (OPERATOR NOTICE)...");
    await page.waitForSelector(dismissBtnSelector, { timeout: 15000 });
    console.log("Dismissing OPERATOR NOTICE.");
    // Dismiss it
    await page.evaluate((el) => (el as HTMLElement).click(), await page.$(dismissBtnSelector));

    // 8. Tutorial step 1: observe. Speed control should be dimmed.
    console.log("Checking Speed Control...");
    const speedControl = await page.waitForSelector("#speed-control.tutorial-dimmed", { timeout: 5000 });
    expect(speedControl).toBeTruthy();

    const pointerEvents = await page.evaluate((el) => {
        return window.getComputedStyle(el).pointerEvents;
    }, speedControl);
    
    console.log("Speed control pointer-events:", pointerEvents);
    
    // FIXED: It should NOT be "none" anymore
    expect(pointerEvents).not.toBe("none");

    const btnPointerEvents = await page.evaluate(() => {
        const btn = document.getElementById("btn-pause-toggle");
        if (!btn) return "none";
        return window.getComputedStyle(btn).pointerEvents;
    });
    
    console.log("Pause button pointer-events:", btnPointerEvents);
    expect(btnPointerEvents).not.toBe("none");

    // Blocking advisor messages freeze the sim (freezeForDialog) and would
    // override resume(): dismiss anything still queued.
    for (let i = 0; i < 4; i++) {
        const dismissed = await page.evaluate(() => {
            const btn = document.querySelector(".advisor-modal-backdrop .advisor-btn[data-id='dismiss']");
            if (btn instanceof HTMLElement) { btn.click(); return true; }
            return false;
        });
        if (!dismissed) break;
        await page.waitForFunction(
            () => !document.querySelector(".advisor-modal-backdrop"),
            { timeout: 5000 },
        ).catch(() => {});
    }

    // Resume FIRST and wait for the worker round-trip: the pause step's
    // condition is settings.isPaused, so entering it while the sim still
    // reports paused would complete it instantly and advance the tutorial.
    await page.evaluate(() => {
        (window as any).GameAppInstance.registry.gameClient.resume();
    });
    await page.waitForFunction(() => {
        const app = (window as any).GameAppInstance;
        const state = app.registry.missionRunner.getCurrentGameState();
        return !app.registry.gameClient.getIsPaused() && state?.settings?.isPaused === false;
    }, { timeout: 5000 });

    // TOGGLE_PAUSE is input-gated until the tutorial's 'pause' step (see
    // TutorialSteps inputGate + TutorialGating e2e): jump there and click in
    // ONE evaluate. Later-step conditions latch while the sim runs (e.g.
    // engagement_engage once an alien dies), so a state update processed
    // between enterStep and the click could forward-complete the tutorial
    // past the pause step and re-gate the button.
    console.log("Entering pause step and clicking Pause...");
    await page.evaluate(() => {
        const app = (window as any).GameAppInstance;
        const tm = app.registry.tutorialManager;
        const state = app.registry.missionRunner.getCurrentGameState();
        const pauseStepIndex = tm.prologueSteps.findIndex((s: any) => s.id === "pause");
        if (pauseStepIndex !== -1) {
            tm.currentStepIndex = pauseStepIndex;
            tm.enterStep(pauseStepIndex, state);
        }
        document.getElementById("btn-pause-toggle")?.click();
    });
    
    // Check if it's paused: the toggle button relabels to the resume label
    // (en-corporate: "> Resume") once paused.
    // Swallow the timeout so a regression fails at the assertion below.
    await page.waitForFunction(() => {
        const btn = document.getElementById("btn-pause-toggle");
        return btn?.textContent?.toLowerCase().includes("resume");
    }, { timeout: 10000 }).catch(() => {});
    const isPaused = await page.evaluate(() => {
        const btn = document.getElementById("btn-pause-toggle");
        return btn?.textContent?.toLowerCase().includes("resume");
    });
    console.log("Is paused:", isPaused);
    expect(isPaused).toBe(true);
  }, 120000);
});
