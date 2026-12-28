/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  click,
  press,
  pause,
  nav,
  startCampaign,
  campaign,
  openNode,
  expectOn,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-avae5: a shop was resolved by only one exit", () => {
  const exits: [string, () => void][] = [
    ["Escape", () => press("Escape")],
    ["the sector map tab", () => click('#screen-campaign-shell .shell-tab[data-id="sector-map"]')],
    ["browser Back", () => window.history.back()],
    [
      "the main menu and back to the campaign",
      () => {
        click("#screen-campaign-shell .shell-menu-button");
        click("#btn-menu-campaign");
      },
    ],
  ];

  it.each(exits)("resolves once on %s", async (_name, leave) => {
    app = await newApp();
    startCampaign(app);
    click("#btn-menu-campaign");
    const shop = openNode(app, "Shop");
    nav(app).onCampaignNodeSelect(shop);
    await pause();

    leave();
    await pause(60);
    // Escape and browser Back ask first (voidlock-skxzq).
    if (document.querySelector(".modal-backdrop")) {
      click(".modal-buttons .primary-button");
      await pause(60);
    }

    await expectOn(app, "campaign");
    expect(campaign(app).history.map((entry) => entry.nodeId)).toEqual([shop.id]);
  });
});
