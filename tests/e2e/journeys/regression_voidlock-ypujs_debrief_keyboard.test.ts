import { describe, expect, it } from "vitest";
import { E2E_URL } from "../config";
import { usePage } from "../utils/pageFixture";

const returnButton = "button[data-action='debrief-return']";
const cases = [
  ["Won", "Enter"], ["Won", "Space"],
  ["Lost", "Enter"], ["Lost", "Space"],
] as const;

describe("voidlock-ypujs: keyboard return from the campaign debrief", () => {
  const getPage = usePage({ width: 1280, height: 800 });

  it.each(cases)("returns from a %s debrief with %s", async (result, key) => {
    const page = getPage();
    await page.goto(E2E_URL);
    await page.waitForFunction(() => !!window.GameAppInstance);
    await page.evaluate((outcome) => {
      const app = window.GameAppInstance!;
      const { campaignManager, navigationOrchestrator } = app.registry;
      campaignManager.startNewCampaign({
        seed: 7,
        difficulty: "Standard",
        overrides: { skipPrologue: true },
      });
      const node = campaignManager.getState()!.nodes.find((entry) => entry.status === "Accessible")!;
      navigationOrchestrator.switchScreenWithArgs({
        id: "debrief",
        force: true,
        showArgs: [{
          nodeId: node.id,
          seed: node.mapSeed,
          result: outcome,
          aliensKilled: 0,
          scrapGained: 0,
          intelGained: 0,
          timeSpent: 1000,
          soldierResults: [],
        }],
      });
    }, result);
    await page.waitForSelector(returnButton, { visible: true });

    let focused = false;
    for (let step = 0; step < 20 && !focused; step++) {
      await page.keyboard.press("Tab");
      focused = await page.$eval(returnButton, (button) =>
        button === document.activeElement && button.matches(":focus-visible"),
      );
    }

    expect(focused, "Tab should reach the return button with visible keyboard focus").toBe(true);
    try {
      await page.waitForFunction((selector) => {
        const button = document.querySelector(selector);
        if (!button || button !== document.activeElement || !button.matches(":focus-visible")) {
          return false;
        }
        const { outlineWidth, outlineStyle } = getComputedStyle(button);
        return parseFloat(outlineWidth) > 0 && outlineStyle !== "none";
      }, { timeout: 2000 }, returnButton);
    } catch (error) {
      const outline = await page.$eval(returnButton, (button) => {
        const { outlineWidth, outlineStyle } = getComputedStyle(button);
        return { outlineWidth, outlineStyle };
      });
      throw new Error(`The focused return outline did not appear: ${JSON.stringify(outline)}`, {
        cause: error,
      });
    }

    await page.keyboard.press(key);
    await page.waitForSelector("#screen-campaign", { visible: true });
    await page.waitForSelector("#screen-debrief", { hidden: true });
  });
});
