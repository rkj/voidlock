import { describe, it, expect, afterAll, beforeAll } from "vitest";
import { getNewPage, closeBrowser } from "../utils/puppeteer";
import type { Page } from "puppeteer";
import { E2E_URL } from "../config";

describe("SquadBuilder Missing Reproduction", () => {
  let page: Page;

  beforeAll(async () => {
    page = await getNewPage();
    await page.setViewport({ width: 1024, height: 768 });
  });

  afterAll(async () => {
    await closeBrowser();
  });

  it("should verify that .squad-builder-container is present during Mission Setup", async () => {
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // 1. Navigate to Custom Mission
    await page.waitForSelector("#btn-menu-custom");
    await page.click("#btn-menu-custom");

    // 2. Wait for Mission Setup screen
    await page.waitForSelector("#screen-mission-setup");

    // 3. Take a screenshot for visual verification
    await page.screenshot({
      path: "tests/e2e/__snapshots__/squad_builder_restored.png",
    });

    // 4. Check if .squad-builder-container exists
    const squadBuilderExists = await page.evaluate(() => {
      return document.querySelector(".squad-builder-container") !== null;
    });

    console.log(`SquadBuilder exists: ${squadBuilderExists}`);
    expect(squadBuilderExists).toBe(true);

    // 5. Check if some unit items are rendered
    const unitItemsCount = await page.evaluate(() => {
      return document.querySelectorAll(".squad-builder-container .soldier-item").length;
    });

    console.log(`Unit items in SquadBuilder: ${unitItemsCount}`);
    expect(unitItemsCount).toBeGreaterThan(0);
  });

  it("should show squad management when preparing a campaign mission", async () => {
    // Re-enabled for voidlock-h9e8d. The old flow expected a separate
    // "Mission Setup (Briefing)" screen; in the current architecture a
    // campaign node click goes straight to the Equipment screen, which
    // hosts the roster/squad management.
    await page.goto(E2E_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();

    // 1. Start a new campaign via the wizard, skipping the prologue.
    await page.waitForSelector("#btn-menu-campaign");
    await page.click("#btn-menu-campaign");
    await page.waitForSelector(".campaign-setup-wizard .primary-button");
    await page.click("#campaign-skip-prologue");
    await page.click(".campaign-setup-wizard .primary-button");

    // 2. Select the first accessible node on the sector map.
    await page.waitForSelector(".campaign-node.accessible");
    await page.click(".campaign-node.accessible");

    // 3. Equipment screen hosts squad management in campaign flow.
    await page.waitForSelector("#screen-equipment", { visible: true });

    await page.screenshot({
      path: "tests/e2e/__snapshots__/squad_builder_campaign.png",
    });

    // 4. Roster soldiers must be rendered (squad-builder context widgets).
    const soldierWidgetCount = await page.evaluate(() => {
      return document.querySelectorAll(
        "#screen-equipment .soldier-widget, #screen-equipment .soldier-item",
      ).length;
    });

    console.log(`Soldier widgets in Campaign equipment: ${soldierWidgetCount}`);
    // The initial campaign roster has 4 soldiers.
    expect(soldierWidgetCount).toBeGreaterThan(0);
  });
});
