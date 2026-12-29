/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import {
  campaign, click, closeApp, expectOn, modalCount, nav, newApp, openNode, pause,
  startCampaign,
} from "../navigation/harness";

let app: GameApp;
afterEach(() => closeApp(app));

it("voidlock-mjgjf: Exit Hub asks before using a depot", async () => {
  app = await newApp();
  startCampaign(app);
  click("#btn-menu-campaign");
  const shop = openNode(app, "Shop");
  nav(app).onCampaignNodeSelect(shop);
  await expectOn(app, "equipment");

  const exitHub = '[data-focus-id="btn-back"]';
  click(exitHub);
  expect(modalCount()).toBe(1);
  click(".modal-buttons button:not(.primary-button)");
  await expectOn(app, "equipment");
  expect(campaign(app).history).toEqual([]);

  click(exitHub);
  expect(modalCount()).toBe(1);
  click(".modal-buttons .primary-button");
  await pause();
  await expectOn(app, "campaign");
  expect(campaign(app).history.map((report) => report.nodeId)).toEqual([shop.id]);
});
