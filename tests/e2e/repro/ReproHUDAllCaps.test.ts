import { describe, expect, test } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enCorporate } from "@src/renderer/i18n/locales/en-corporate";

describe("Reproduction: HUD All-caps labels (voidlock-8ai79)", () => {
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
    
    // We now expect Title Case per Spec 11.1
    expect(text).toBe(expectedText);
    
    // Verify it's NOT forced to uppercase by CSS
    const isUppercaseCSS = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return false;
        return window.getComputedStyle(el).textTransform === "uppercase";
    }, selector);
    
    expect(isUppercaseCSS).toBe(false);
  };

  test("HUD labels like Deployment Phase, Start Mission, and Objectives should be Title Case", async () => {
    const page = getPage();
    await page.goto(E2E_URL);

    // Go to Mission Setup
    await page.waitForSelector("#btn-menu-custom", { visible: true });
    await page.click("#btn-menu-custom");
    
    // MUST go to Equipment Screen to select units now
    await page.waitForSelector("#btn-goto-equipment", { visible: true });
    await page.click("#btn-goto-equipment");

    // Select a unit to allow launching
    await page.waitForSelector(".soldier-widget-roster.clickable", { visible: true });
    await page.click(".soldier-widget-roster.clickable");
    
    // Back to Mission Setup
    const backBtn = await page.waitForSelector('[data-focus-id="btn-back"]');
    if (!backBtn) throw new Error("Back button not found");
    await backBtn.click();

    // Launch Mission (Deployment Phase)
    await page.waitForSelector("#btn-launch-mission", { visible: true });
    await page.click("#btn-launch-mission");
    
    await page.waitForSelector("#screen-mission", { visible: true });
    // Wait for the deployment HUD to render before inspecting its labels
    await page.waitForSelector(".deployment-title", { visible: true });

    // 1. Check Deployment Phase Title
    await checkIsTitleCase(".deployment-title", enCorporate[I18nKeys.hud.deployment_phase]);
    
    // Autofill deployment
    await page.waitForSelector("#btn-autofill-deployment", { visible: true });
    await page.click("#btn-autofill-deployment");

    // 2. Check Start Mission Button
    await page.waitForSelector("#btn-start-mission:not([disabled])", { visible: true });
    await checkIsTitleCase("#btn-start-mission", enCorporate[I18nKeys.hud.start_mission]);
    
    // Start Mission to see Objectives
    await page.click("#btn-start-mission");
    await page.waitForSelector(".objectives-status h3", { visible: true });
    
    // 3. Check Objectives Header
    await checkIsTitleCase(".objectives-status h3", enCorporate[I18nKeys.hud.objectives_title]);

    // 4. Check Enemy Intel Header
    await checkIsTitleCase(".enemy-intel h3", enCorporate[I18nKeys.hud.intel_title]);
  });
});
