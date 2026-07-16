import { describe, it, expect, beforeAll } from "vitest";
import { usePage } from "../utils/pageFixture";
import { E2E_URL } from "../config";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enCorporate } from "@src/renderer/i18n/locales/en-corporate";

describe("Campaign Settings Tab E2E Verification", () => {
  const getPage = usePage({ width: 1024, height: 768 });

  beforeAll(() => {
    getPage().on("console", (msg) => console.log("BROWSER:", msg.text()));
  });

  it("should display Settings tab in Campaign shell and render SettingsScreen", async () => {
    const page = getPage();
    await page.goto(E2E_URL);

    // 1. Navigate to Campaign
    await page.waitForSelector("#btn-menu-campaign");
    await page.click("#btn-menu-campaign");

    // Wait for the transition: either the setup wizard or the campaign shell appears
    await page.waitForFunction(() => {
      const wizard = document.querySelector(".campaign-setup-wizard");
      const shell = document.querySelector("#campaign-shell");
      return (
        (wizard && window.getComputedStyle(wizard).display !== "none") ||
        (shell && window.getComputedStyle(shell).display === "flex")
      );
    }, { timeout: 10000 });

    // Check if we are at the wizard or campaign screen
    const screenInfo = await page.evaluate(() => {
      const wizard = document.querySelector(".campaign-setup-wizard");
      const campaign = document.querySelector("#screen-campaign");
      const shell = document.querySelector("#campaign-shell");
      return {
        wizardVisible:
          wizard && window.getComputedStyle(wizard).display !== "none",
        campaignVisible:
          campaign && window.getComputedStyle(campaign).display === "flex",
        shellVisible:
          shell && window.getComputedStyle(shell).display === "flex",
        url: window.location.hash,
      };
    });

    if (screenInfo.wizardVisible) {
      await page.click(".difficulty-card:nth-child(1)");
      
      // Skip Tutorial Prologue to reach Sector Map and see all tabs
      await page.click("#campaign-skip-prologue");

      await page.click('[data-focus-id="btn-start-campaign"]');
    }

    // 2. Wait for Shell tabs (covers the wizard -> shell transition)
    await page.waitForSelector(".tab-button", { timeout: 10000 });

    // 3. Verify presence of Settings tab
    const tabs = await page.evaluate(() => {
      return Array.from(document.querySelectorAll(".tab-button")).map(
        (t) => t.textContent,
      );
    });
    const settingsTabLabel = enCorporate[I18nKeys.hud.shell.terminal];
    expect(tabs).toContain(settingsTabLabel);

    // 4. Click Settings tab
    await page.evaluate((label) => {
      const tabList = Array.from(document.querySelectorAll(".tab-button"));
      const settingsTab = tabList.find(
        (t) => t.textContent === label,
      ) as HTMLElement;
      settingsTab.click();
    }, settingsTabLabel);

    // 5. Wait for Settings screen
    await page.waitForSelector("#screen-settings", { timeout: 5000 });

    // 6. Verify Settings screen is visible
    const isVisible = await page.evaluate(() => {
      const screen = document.querySelector("#screen-settings") as HTMLElement;
      return screen && window.getComputedStyle(screen).display === "flex";
    });
    expect(isVisible).toBe(true);

    // 7. Take a screenshot for visual confirmation
    await page.screenshot({
      path: "campaign_settings_verification.png",
    });
  });
});
