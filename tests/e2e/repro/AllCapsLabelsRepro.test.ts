import { describe, expect, test, beforeAll } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enCorporate } from "@src/renderer/i18n/locales/en-corporate";

describe("UI labels are rendered in Title Case", () => {
  const getPage = usePage({ width: 1024, height: 768 });

  beforeAll(() => {
    getPage().on('console', msg => console.log('BROWSER:', msg.text()));
  });

  test("UI labels are rendered in Title Case", async () => {
    const page = getPage();
    // Helper to get text content
    const getText = async (selector: string) => {
      try {
        await page.waitForSelector(selector, { timeout: 10000 });
        const el = await page.$(selector);
        if (!el) return null;
        return await page.evaluate((e) => e.textContent?.trim(), el);
      } catch (e) {
        return null;
      }
    };

    await page.goto(E2E_URL, { waitUntil: "load" });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: "load" });
    
    // Wait for App to be ready
    await page.waitForFunction(() => (window as any).__VOIDLOCK_READY__ === true);
    
    await page.waitForSelector("#btn-menu-custom");

    // 1. Navigate to Custom Mission -> Mission Setup
    console.log("Navigating to Custom Mission...");
    await page.click("#btn-menu-custom");
    await page.waitForSelector("#screen-mission-setup", { visible: true });
    console.log("In Mission Setup");

    // 2. Add first soldier to squad (waitForSelector below covers SquadBuilder render)
    console.log("Waiting for soldier card...");
    await page.waitForSelector(".roster-list .soldier-card");
    const cardCount = await page.evaluate(
      () => document.querySelectorAll(".roster-list .soldier-card").length,
    );
    console.log(`Found ${cardCount} cards in roster`);
    // Click via a fresh DOM query: the SquadBuilder re-renders after load, so a
    // previously captured element handle can go stale.
    await page.evaluate(() => {
      (document.querySelector(".roster-list .soldier-card") as HTMLElement | null)?.click();
    });
    console.log("Clicked first soldier card");

    // The click either adds the soldier (its card leaves the roster list) or,
    // if the default squad is already full, shows a "max squad" modal alert.
    await page.waitForFunction(
      (before) =>
        document.querySelectorAll(".roster-list .soldier-card").length < before ||
        !!document.querySelector(".modal-backdrop"),
      {},
      cardCount,
    );
    // Dismiss the "max squad" alert if it appeared so it doesn't linger.
    await page.evaluate(() => {
      const btn = document.querySelector(".modal-backdrop button") as HTMLElement | null;
      btn?.click();
    });
    await page.screenshot({ path: "tests/e2e/__snapshots__/debug_after_roster_click.png" });
    
    // 3. Equipment screen check
    console.log("Clicking Equipment & Supplies via evaluate...");
    await page.evaluate(() => {
        const btn = document.getElementById("btn-goto-equipment");
        if (btn) btn.click();
        else console.log("btn-goto-equipment NOT FOUND in evaluate");
    });
    await page.waitForSelector("#screen-equipment", { visible: true, timeout: 10000 });
    console.log("In Equipment screen");

    // Wait for the inspector to render its section headers
    await page.waitForFunction(() =>
      document.querySelectorAll("#screen-equipment h3").length > 0,
    );

    const soldierAttributesText = await page.evaluate(() => {
        const h3s = Array.from(document.querySelectorAll("#screen-equipment h3"));
        return h3s.map(h => h.textContent?.trim());
    });
    console.log("H3s in Equipment screen:", soldierAttributesText);
    expect(soldierAttributesText).toContain("Asset Integrity Profile");

    // 4. Confirm Squad to go back to Setup
    await page.evaluate(() => {
        const btn = document.querySelector("[data-focus-id='btn-back']") as HTMLElement;
        if (btn) btn.click();
    });
    await page.waitForSelector("#screen-mission-setup", { visible: true });

    // Launch Mission to get to Deployment Phase
    await page.evaluate(() => {
        const btn = document.getElementById("btn-launch-mission");
        if (btn) btn.click();
    });
    console.log("Clicked Launch Mission");
    await page.waitForSelector("#screen-mission", { visible: true });
    console.log("In Mission screen");

    // Deployment Phase
    const deploymentPhaseText = await getText(".deployment-title");
    console.log("Deployment Phase text:", deploymentPhaseText);
    expect(deploymentPhaseText).toBe("Asset Deployment Phase");

    // Autofill deployment to enable Start Mission
    await page.waitForSelector("#btn-autofill-deployment", { visible: true });
    await page.evaluate(() => {
        const btn = document.getElementById("btn-autofill-deployment");
        if (btn) btn.click();
    });

    // Start Mission (waitForSelector below covers the autofill state update)
    await page.waitForSelector("#btn-start-mission:not([disabled])", { visible: true, timeout: 10000 });
    const startMissionText = await getText("#btn-start-mission");
    console.log("Start Mission text:", startMissionText);
    expect(startMissionText).toBe("Start Mission");

    // 5. Objectives (HUDManager.ts)
    // Start mission to get out of deployment
    await page.evaluate(() => {
        const btn = document.getElementById("btn-start-mission");
        if (btn) btn.click();
    }); 
    console.log("Clicked Start Mission");
    
    // Wait for "Recovery Targets" to appear in right panel
    await page.waitForSelector(".objectives-status h3", { visible: true });
    const objectivesTitle = await page.evaluate(() => {
        const h3s = Array.from(document.querySelectorAll(".objectives-status h3"));
        return h3s[0]?.textContent?.trim();
    });
    console.log("Objectives title:", objectivesTitle);
    expect(objectivesTitle).toBe(enCorporate[I18nKeys.hud.objectives_title]);

    // 6. Objectives toggle (index.html)
    const objectivesToggle = await getText("#btn-toggle-right");
    console.log("Objectives toggle text:", objectivesToggle);
    expect(objectivesToggle).toBe("Targets");

    // 7. Mission Success / Failed & Return to Command Bridge (DebriefScreen.ts)
    // Force win
    await page.keyboard.press("Backquote"); // Toggle debug overlay (Spec 8.2)
    await page.waitForSelector("#btn-force-win", { visible: true });
    await page.evaluate(() => {
        const btn = document.getElementById("btn-force-win");
        if (btn) btn.click();
    });
    await page.waitForSelector("#screen-debrief", { visible: true, timeout: 10000 });

    const debriefHeader = await getText("#screen-debrief .debrief-header");
    console.log("Debrief header text:", debriefHeader);
    expect(debriefHeader).toBe(enCorporate[I18nKeys.screen.debrief.header_success]);

    const returnBtn = await getText("button[data-action='debrief-return']");
    console.log("Return button text:", returnBtn);
    expect(returnBtn).toBe(enCorporate[I18nKeys.screen.debrief.return]);
  }, 60000);
});
