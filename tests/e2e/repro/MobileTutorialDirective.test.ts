import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";
import { getNewPage, closeBrowser } from "../utils/puppeteer";

describe("Mobile Tutorial Directive Verification", () => {
  let page: Page;

  beforeEach(async () => {
    page = await getNewPage();
    // Emulate iPhone 12/13
    await page.setUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 14_7_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.1.2 Mobile/15E148 Safari/604.1");
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  });

  afterEach(async () => {
    await closeBrowser();
  });

  it("should show mobile-appropriate directive for the pause step", async () => {
    // Navigate to the app and clear storage
    await page.goto(`${E2E_URL}/#screen-main-menu`, { waitUntil: "load" });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: "load" });

    // 1. Start Campaign (evaluate-based clicks: emulated-touch tap
    // coordinates are unreliable in headless mobile viewports)
    await page.waitForSelector("#btn-menu-campaign", { visible: true });
    await page.evaluate(() => {
      (document.getElementById("btn-menu-campaign") as HTMLElement | null)?.click();
    });

    // 2. Click the wizard's start button.
    // "Skip Tutorial Prologue" must stay unchecked so the prologue runs.
    const startBtnSelector = ".campaign-setup-wizard .primary-button";
    await page.waitForSelector(startBtnSelector, { visible: true });
    await page.evaluate((sel) => {
      (document.querySelector(sel) as HTMLElement | null)?.click();
    }, startBtnSelector);

    // 2b. Launch from the Equipment screen and dismiss the two intro
    // narrative messages (same flow as TutorialGating.test.ts).
    await page.waitForSelector("#screen-equipment", { visible: true });
    await page.evaluate(() => {
      (document.querySelector('[data-focus-id="btn-launch-mission"]') as HTMLElement | null)?.click();
    });
    for (let i = 0; i < 2; i++) {
      await page.waitForSelector(".advisor-btn[data-id='dismiss']", { visible: true });
      const prevTitle = await page.evaluate(
        () => document.querySelector(".advisor-title")?.textContent ?? "",
      );
      await page.evaluate(() => {
        (document.querySelector(".advisor-btn[data-id='dismiss']") as HTMLElement | null)?.click();
      });
      // Dismiss either closes the modal or advances the queue to the next message
      await page.waitForFunction(
        (prev) => {
          const title = document.querySelector(".advisor-title")?.textContent ?? "";
          return !document.querySelector(".advisor-modal-backdrop") || title !== prev;
        },
        { timeout: 10000 },
        prevTitle,
      );
    }

    // 3. Wait for mission to load (increased timeout)
    await page.waitForSelector("#screen-mission", { visible: true, timeout: 60000 });

    // 4. Deterministically drive the tutorial to the 'pause' step (the
    // step can auto-complete if the game is already paused, so waiting
    // for the directive text to appear naturally is racy).
    await page.waitForFunction(() => {
      const el = document.getElementById("tutorial-directive-text");
      return !!el?.textContent;
    }, { timeout: 30000 });

    // The pause step completes as soon as the sim is paused: resume first so
    // the step (and its directive) sticks.
    await page.evaluate(() => {
      const app = (window as any).GameAppInstance;
      app.registry.gameClient.resume();
    });
    // resume() is applied asynchronously by the sim: wait until the state is
    // actually unpaused before entering the step, or it completes instantly.
    await page.waitForFunction(() => {
      const app = (window as any).GameAppInstance;
      return app.registry.missionRunner.getCurrentGameState()?.settings?.isPaused === false;
    }, { timeout: 15000 });
    // 5. Enter the pause step and read the directive in ONE evaluate:
    // enterStep writes the directive synchronously, and later-step
    // conditions latch while the sim runs (e.g. engagement_engage once an
    // alien dies), so any state update processed between enterStep and the
    // read could forward-complete the tutorial past the pause step.
    const directiveText = await page.evaluate(() => {
      const app = (window as any).GameAppInstance;
      const tm = app.registry.tutorialManager;
      const state = app.registry.missionRunner.getCurrentGameState();
      const pauseStepIndex = tm.prologueSteps.findIndex((s: any) => s.id === "pause");
      if (pauseStepIndex !== -1) {
        tm.currentStepIndex = pauseStepIndex;
        tm.enterStep(pauseStepIndex, state);
      }
      return document.getElementById("tutorial-directive-text")?.textContent ?? "";
    });
    console.log("Current Tutorial Directive:", directiveText);

    // FAILURE CASE: If it says "Press [Space]", the bug is reproduced.
    expect(directiveText).toContain("Tap 'Pause'");
    expect(directiveText).not.toContain("Press [Space]");
  }, 120000);
});
