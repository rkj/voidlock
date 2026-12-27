// @vitest-environment jsdom
/**
 * An Ironman defeat ends the save once its summary has been shown
 * (voidlock-ehfh1).
 */
import { describe, it, expect, afterEach } from "vitest";
import {
  newApp,
  closeApp,
  reload,
  startCampaign,
  campaign,
  nav,
  expectOn,
  report,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import type { GameRules } from "@src/shared/campaign_types";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

const saved = () => localStorage.getItem(CAMPAIGN_DEFAULTS.STORAGE_KEY);

/** The debrief of the campaign's last mission. */
function showDefeatDebrief(difficulty: GameRules["difficulty"]) {
  startCampaign(app);
  campaign(app).rules.difficulty = difficulty;
  campaign(app).status = "Defeat";
  nav(app).switchScreen("mission", true);
  app.registry.screenManager.showEx({ id: "debrief", isCampaign: true });
  nav(app).switchScreenWithArgs({
    id: "debrief",
    force: true,
    isCampaign: true,
    showArgs: [{ ...report("node"), result: "Lost" }],
  });
}

describe("voidlock-ehfh1: the Ironman save goes after the defeat summary", () => {
  it("deletes the save and keeps the summary on screen", async () => {
    app = await newApp();
    showDefeatDebrief("Ironman");
    expect(saved()).not.toBeNull();

    nav(app).continueFromDebrief();

    await expectOn(app, "campaign-summary");
    expect(saved()).toBeNull();
    expect(document.querySelector("#screen-campaign-summary .summary-header")).not.toBeNull();

    await closeApp(app);
    app = await reload();
    await expectOn(app, "main-menu");
  });

  it("leaves another difficulty's save until the player leaves", async () => {
    app = await newApp();
    showDefeatDebrief("Standard");

    nav(app).continueFromDebrief();

    await expectOn(app, "campaign-summary");
    expect(saved()).not.toBeNull();
  });
});
