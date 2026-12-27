/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  click,
  pause,
  nav,
  report,
  startCampaign,
  campaign,
  openNode,
  expectOn,
  shell,
} from "../navigation/harness";
import { describe, it, expect, afterEach, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-1znet: a campaign save captured the custom flow", () => {
  async function customWithSave() {
    app = await newApp();
    startCampaign(app, false);
    openNode(app);
    click("#btn-menu-custom");
    await pause();
  }

  it("keeps the custom tabs and returns to custom setup", async () => {
    await customWithSave();

    click('#screen-campaign-shell .shell-tab[data-id="stats"]');
    await pause();
    expect(shell().tab).toBe("stats");
    click('#screen-campaign-shell .shell-tab[data-id="setup"]');
    await pause();

    await expectOn(app, "mission-setup");
  });

  it("returns from a custom debrief to the main menu, campaign untouched", async () => {
    await customWithSave();
    campaign(app).history.push({ ...report("done") });
    const select = vi.spyOn(app.registry.campaignManager, "selectNode");
    nav(app).switchScreen("mission");
    nav(app).switchScreenWithArgs({ id: "debrief", showArgs: [report()] });

    click("#screen-debrief .debrief-footer .debrief-button:first-child");
    await pause();

    expect(select).not.toHaveBeenCalled();
    await expectOn(app, "main-menu");
  });
});
