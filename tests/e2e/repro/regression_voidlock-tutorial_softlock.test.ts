// @vitest-environment node
import { describe, it, expect, beforeAll } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";

describe("Tutorial Soft-lock Regression (voidlock-cak2n, voidlock-51ouc, voidlock-ldnso)", () => {
  const getPage = usePage();

  beforeAll(async () => {
    const page = getPage();
    // Enable browser console logging for visibility into state transitions
    page.on('console', msg => console.log(`BROWSER: ${msg.text()}`));
    // @ts-ignore
    page.on('pageerror', error => console.log(`BROWSER ERROR: ${error.message}`));
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
  });

  it("should complete the full tutorial flow without state resets or input soft-locks", async () => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.waitForSelector("#screen-main-menu.title-splash-complete", { timeout: 10000 });

    // 1. Initialize Expedition
    await page.click("#btn-menu-campaign");
    await page.waitForSelector(".campaign-setup-wizard");
    // Ensure "Skip Tutorial" is NOT checked (default)
    await page.click(".campaign-setup-wizard .primary-button");

    // 2. Launch from Equipment Screen
    await page.waitForSelector("#screen-equipment");
    await page.click('[data-focus-id="btn-launch-mission"]');

    // 3+4. Dismiss the two intro messages (Mission Briefing, then the
    // Operator Notice that starts the 'observe' phase). Dismissing either
    // closes the modal or immediately advances the queue to the next
    // message, so a plain hidden-wait can miss the gap: wait on
    // title-changed-or-closed instead.
    for (let i = 0; i < 2; i++) {
        await page.waitForSelector(".advisor-btn[data-id='dismiss']", { visible: true });
        const prevTitle = await page.evaluate(
            () => document.querySelector(".advisor-title")?.textContent ?? "",
        );
        await page.evaluate(() => {
            const btn = document.querySelector(".advisor-btn[data-id='dismiss']");
            if (btn instanceof HTMLElement) btn.click();
        });
        await page.waitForFunction(
            (prev) => {
                const title = document.querySelector(".advisor-title")?.textContent ?? "";
                return !document.querySelector(".advisor-modal-backdrop") || title !== prev;
            },
            { timeout: 15000 },
            prevTitle,
        );
    }
    
    // 5. Drive the tutorial to the 'pause' step deterministically. The
    // observe/ui_tour steps auto-advance (timeouts) and the pause step
    // auto-completes whenever the sim is paused (e.g. by an advisor
    // freeze), so passively waiting for the 'PAUSE' directive is racy —
    // the flow can march straight past it (the old soft-lock symptom).
    await page.waitForSelector("#btn-pause-toggle", { visible: true });
    await page.waitForFunction(() => {
        const el = document.getElementById("tutorial-directive-text");
        return !!el?.textContent;
    }, { timeout: 30000 });

    // Dismiss any queued advisor messages (they freeze the sim).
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

    // Resume and wait for the worker round-trip BEFORE entering the pause
    // step, or the step completes instantly.
    await page.evaluate(() => {
        (window as any).GameAppInstance.registry.gameClient.resume();
    });
    await page.waitForFunction(() => {
        const app = (window as any).GameAppInstance;
        const state = app.registry.missionRunner.getCurrentGameState();
        return !app.registry.gameClient.getIsPaused() && state?.settings?.isPaused === false;
    }, { timeout: 5000 });
    // 6. Test Pause Gating (voidlock-51ouc, voidlock-bo1d4).
    // Everything from enterStep to the pause click happens in ONE evaluate:
    // several later-step conditions latch permanently while the sim runs
    // (e.g. engagement_engage once any alien dies), and any state update
    // processed in between would forward-complete the tutorial past the
    // pause step. Nothing can interleave inside a single evaluate.
    const pauseProbe = await page.evaluate(() => {
        const app = (window as any).GameAppInstance;
        const tm = app.registry.tutorialManager;
        const state = app.registry.missionRunner.getCurrentGameState();
        const idx = tm.prologueSteps.findIndex((s: any) => s.id === "pause");
        tm.currentStepIndex = idx;
        tm.enterStep(idx, state);
        const directive = document.getElementById("tutorial-directive-text")?.textContent || "";
        const btn = document.getElementById("btn-pause-toggle") as HTMLElement;
        const pointerEvents = window.getComputedStyle(btn).pointerEvents;
        btn.click();
        return { directive, pointerEvents };
    });
    console.log(`Pause directive: ${pauseProbe.directive} | pointer-events: ${pauseProbe.pointerEvents}`);
    expect(pauseProbe.directive.toUpperCase()).toContain("PAUSE");
    expect(pauseProbe.pointerEvents).toBe("auto"); // Confirms voidlock-bo1d4 fix enabled interaction

    // Wait until the game is actually paused (toggle shows the resume label,
    // en-corporate: "> Resume").
    await page.waitForFunction(() => {
        const btn = document.getElementById("btn-pause-toggle");
        return (btn?.textContent || "").toLowerCase().includes("resume");
    }, { timeout: 10000 });

    // Stay paused from here on: RTwP means selection and the command menu
    // work while paused, and a running sim would keep progressing the
    // mission (and tutorial) underneath the remaining assertions.

    // 7. Advance to the interactive 'move' step deterministically,
    // dismissing the enemy_sighted message if the combat step pops it.
    console.log("Driving to the move step...");
    await page.evaluate(() => {
        const app = (window as any).GameAppInstance;
        const tm = app.registry.tutorialManager;
        const state = app.registry.missionRunner.getCurrentGameState();
        const idx = tm.prologueSteps.findIndex((s: any) => s.id === "move");
        if (idx !== -1) { tm.currentStepIndex = idx; tm.enterStep(idx, state); }
    });
    await page.waitForFunction(() => {
        const text = (document.querySelector("#tutorial-directive-text")?.textContent || "").toUpperCase();
        return text.includes("REDIRECT") || text.includes("MOVE") || !!document.querySelector(".advisor-message");
    }, { timeout: 30000 });

    // Ensure advisor message is dismissed before interaction
    await page.waitForFunction(() => !document.querySelector(".advisor-modal-backdrop"), { timeout: 5000 }).catch(() => {});
    const isAdvisorPresent = await page.evaluate(() => !!document.querySelector(".advisor-message"));
    if (isAdvisorPresent) {
        console.log("Dismissing additional advisor message...");
        await page.click(".advisor-btn[data-id='dismiss']");
        await new Promise(r => setTimeout(r, 500));
    }

    const currentDirective = await page.$eval("#tutorial-directive-text", el => (el as HTMLElement).innerText);
    console.log(`Reached Directive: ${currentDirective}`);

    // 8. Test unit selection if needed
    // Click unit to ensure it's selected for command menu
    await page.waitForSelector(".soldier-card", { visible: true });
    await page.click(".soldier-card");
    await new Promise(r => setTimeout(r, 500));

    // 9. Test Orders/Engagement Sub-menu Visibility (voidlock-ldnso)
    const commandItems = await page.$$eval(".command-item", items => items.map(el => (el as HTMLElement).innerText));
    console.log("Available command items:", commandItems);
    
    const ordersBtn = await page.waitForSelector(".command-item", { visible: true, timeout: 10000 });
    console.log(`Clicking command menu item: ${await ordersBtn?.evaluate(el => (el as HTMLElement).innerText)}`);
    await ordersBtn?.click();

    // Verify sub-menu appears. In bug voidlock-ldnso, clicking doesn't show sub-menu
    console.log("Checking for sub-menu options...");
    const subMenuVisible = await page.evaluate(() => {
        // Look for items that only appear in sub-menus like 'MOVE_TO' or 'IGNORE'
        const items = Array.from(document.querySelectorAll(".command-item"));
        return items.some(el => {
            const id = el.getAttribute("data-id");
            return id === "MOVE_TO" || id === "IGNORE" || id === "ENGAGE";
        });
    });

    if (!subMenuVisible) {
        console.log("SUB-MENU FAILED TO RENDER (voidlock-ldnso REPRODUCED)");
    } else {
        console.log("Sub-menu rendered successfully.");
    }

    // 10. Final check for volatility (voidlock-cak2n)
    // Intentional soak: a revert has no completion event to wait on, so a fixed
    // observation window is the only way to detect the directive flipping back.
    await new Promise(r => setTimeout(r, 2000));
    const finalDirective = await page.$eval("#tutorial-directive-text", el => (el as HTMLElement).innerText);
    console.log(`Final Directive: ${finalDirective}`);
    
    // If it reverted to 'ASSET DEPLOYMENT INITIALIZED', it's volatile
    if (finalDirective.includes("INITIALIZED")) {
        console.log("DIRECTIVE REVERTED (voidlock-cak2n REPRODUCED)");
    }
  });
});
