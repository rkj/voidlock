/**
 * @vitest-environment jsdom
 *
 * voidlock-3ht3i: leaving the campaign Ready Room with no sector node selected
 * saved the campaign squad and map settings over the custom mission setup.
 */
import {
  newApp,
  closeApp,
  click,
  startCampaign,
  expectOn,
  nav,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { ConfigManager } from "@src/renderer/ConfigManager";

const clickTab = (id: string) =>
  click(`#screen-campaign-shell .shell-tab[data-id="${id}"]`);

describe("Campaign Ready Room without a sector node", () => {
  let app: GameApp;
  afterEach(async () => {
    await closeApp(app);
  });

  it("leaves the saved custom mission setup alone", async () => {
    app = await newApp();
    click("#btn-menu-custom");
    app.registry.missionSetupManager.saveCurrentConfig();
    const custom = ConfigManager.loadCustom();
    click("#btn-goto-equipment");
    nav(app).goBack();
    nav(app).switchScreen("main-menu");

    startCampaign(app);
    click("#btn-menu-campaign");
    clickTab("ready-room");
    await expectOn(app, "equipment");
    clickTab("sector-map");

    expect(ConfigManager.loadCustom()).toEqual(custom);
    expect(ConfigManager.loadCampaign()?.squadConfig.soldiers.length).toBeGreaterThan(0);
  });
});
