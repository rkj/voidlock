// @vitest-environment node
import { afterEach, expect, it } from "vitest";
import type { BrowserContext, Page } from "puppeteer";
import { MissionType } from "@src/shared/types";
import { E2E_URL } from "../config";
import { getBrowser } from "../utils/puppeteer";

let context: BrowserContext | undefined;
afterEach(async () => { await context?.close(); });

async function phonePage() {
  const browser = await getBrowser();
  context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 393, height: 873, isMobile: true, hasTouch: true });
  await page.goto(E2E_URL);
  await page.waitForFunction(() => window.GameAppInstance !== undefined);
  await page.waitForSelector("#btn-menu-custom", { visible: true });
  return page;
}

async function expectWithinViewport(page: Page, selector: string) {
  await page.waitForFunction((query) => {
    const element = document.querySelector(query);
    if (!element) return false;
    let top = 0;
    let bottom = innerHeight;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      if (/auto|scroll|hidden|clip/.test(getComputedStyle(parent).overflowY)) {
        const box = parent.getBoundingClientRect();
        top = Math.max(top, box.top);
        bottom = Math.min(bottom, box.bottom);
      }
    }
    const bounds = element.getBoundingClientRect();
    return bounds.height > 0 && bounds.top >= top - 1 && bounds.bottom <= bottom + 1;
  }, { timeout: 5000 }, selector);
}

it("voidlock-j6t6k: the Orientation briefing fits the phone and holds the clock", async () => {
  const page = await phonePage();
  await page.evaluate((type) => {
    const app = window.GameAppInstance;
    if (!app) throw new Error("App is not ready");
    const { campaignManager, navigationOrchestrator, missionRunner } = app.registry;
    campaignManager.startNewCampaign({ seed: 7, difficulty: "Standard" });
    const state = campaignManager.getState();
    navigationOrchestrator.handleExternalScreenChange("campaign", true);
    const first = state?.nodes.find((node) => node.missionType === type);
    if (!first) throw new Error("No Orientation node");
    navigationOrchestrator.onCampaignNodeSelect(first);
    missionRunner.launchMission();
  }, MissionType.Prologue);
  await page.waitForSelector(".advisor-modal-backdrop .advisor-btn", { visible: true });
  await expectWithinViewport(page, ".advisor-modal-backdrop .advisor-message");
  const time = () => page.evaluate(() => window.GameAppInstance?.registry.missionRunner.getCurrentGameState()?.t);
  const before = await time();
  expect(before).toBeDefined();
  await new Promise((done) => setTimeout(done, 1500));
  expect(await time()).toBe(before);
});

it("voidlock-uszno and voidlock-by0lh: deployment shows the squad, and live orders show Extract", async () => {
  const page = await phonePage();
  await page.click("#btn-menu-custom");
  await page.evaluate(() => {
    const app = window.GameAppInstance;
    if (!app) throw new Error("App is not ready");
    app.registry.missionSetupManager.manualDeployment = true;
    app.registry.missionRunner.launchMission();
  });
  await expectWithinViewport(page, ".deployment-unit-item:nth-child(4)");
  await page.click("#btn-autofill-deployment");
  await page.waitForFunction(() => {
    const button = document.querySelector<HTMLButtonElement>("#btn-start-mission");
    return button && !button.disabled;
  });
  await page.click("#btn-start-mission");
  await expectWithinViewport(page, '.command-item[data-index="5"]');
});

it("voidlock-ysilg: a long debrief leaves the return, export and playback actions visible", async () => {
  const page = await phonePage();
  await page.evaluate(() => {
    const app = window.GameAppInstance;
    if (!app) throw new Error("App is not ready");
    app.registry.navigationOrchestrator.switchScreenWithArgs({
      id: "debrief",
      force: true,
      showArgs: [{
        nodeId: "custom", seed: 17, result: "Lost",
        timeSpent: 54_000, aliensKilled: 8, scrapGained: 0, intelGained: 0,
        soldierResults: ["Riley Vasquez", "Camille Moreau", "Leonard Wierzbowski", "Avery Bishop"]
          .map((name, index) => ({
            soldierId: String(index), name, status: "Dead", killedBy: "xeno-mite",
            diedAt: 5_000 * (index + 1), xpBefore: 75, xpGained: 0,
            kills: 0, promoted: false, extracted: false,
          })),
      }],
    });
  });
  await expectWithinViewport(page, ".debrief-footer");
  await expectWithinViewport(page, ".replay-controls");
});
