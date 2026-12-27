/**
 * @vitest-environment jsdom
 *
 * voidlock-hr03o: after the opening mission the game picked the next node and
 * left only the Ready Room tab, even when the player had skipped the prologue.
 */
import {
  newApp,
  closeApp,
  click,
  nav,
  pause,
  startCampaign,
  campaign,
  openNode,
  report,
  expectOn,
  modalCount,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import type { CampaignNode } from "@src/shared/campaign_types";

const tabs = () =>
  Array.from(
    document.querySelectorAll("#screen-campaign-shell .shell-tab"),
    (tab) => tab.getAttribute("data-id") ?? "",
  );

/** Finishes the opening mission and leaves the debrief on screen. */
async function finishOpeningMission(app: GameApp, next: CampaignNode["type"]) {
  click("#btn-menu-campaign");
  const opening = openNode(app);
  app.registry.campaignManager.processMissionResult(report(opening.id));
  campaign(app)
    .nodes.filter((n) => n.status === "Accessible")
    .forEach((n) => (n.type = next));
  nav(app).switchScreen("mission");
  void nav(app).switchScreenWithArgs({
    id: "debrief",
    showArgs: [report(opening.id)],
  });
  await pause();
  expect(app.registry.screenManager.getCurrentScreen()).toBe("debrief");
}

describe("After the opening mission", () => {
  let app: GameApp;
  afterEach(async () => {
    await closeApp(app);
  });

  const types: CampaignNode["type"][] = ["Combat", "Elite", "Shop", "Event"];

  it.each(types)(
    "with the prologue skipped, the sector map lets the player choose (%s)",
    async (type) => {
      app = await newApp();
      startCampaign(app, true);
      await finishOpeningMission(app, type);
      expect(campaign(app).history).toHaveLength(1);

      nav(app).continueFromDebrief();
      await pause();

      await expectOn(app, "campaign");
      expect(modalCount()).toBe(0);
      expect(tabs()).toContain("sector-map");
      expect(tabs()).toContain("engineering");
    },
  );

  it("with the tutorial running, the Ready Room is still opened for the player", async () => {
    app = await newApp();
    startCampaign(app, false);
    await finishOpeningMission(app, "Combat");

    nav(app).continueFromDebrief();
    await pause();

    await expectOn(app, "equipment");
    expect(tabs()).toEqual(["ready-room"]);
  });
});
