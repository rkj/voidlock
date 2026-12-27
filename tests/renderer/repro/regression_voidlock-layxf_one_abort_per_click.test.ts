/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  pause,
  click,
  nav,
  modalCount,
  startCampaign,
  openNode,
  campaign,
  expectOn,
} from "../navigation/harness";
import { describe, it, expect, afterEach, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-layxf: one Give Up click queued two confirmations", () => {
  async function inCampaignMission() {
    app = await newApp();
    startCampaign(app);
    nav(app).switchScreen("campaign", true);
    nav(app).onCampaignNodeSelect(openNode(app));
    app.registry.missionRunner.launchMission();
    await expectOn(app, "mission");
  }

  it("asks once, and cancelling leaves no second dialog", async () => {
    await inCampaignMission();

    click("#btn-give-up");
    await pause();
    expect(modalCount()).toBe(1);
    click(".modal-buttons button:not(.primary-button)");
    await pause();

    expect(modalCount()).toBe(0);
    await expectOn(app, "mission");
  });

  it("reports the abandoned mission once", async () => {
    await inCampaignMission();
    const record = vi.spyOn(app.registry.campaignManager, "processMissionResult");

    click("#btn-give-up");
    await pause();
    click(".modal-buttons .primary-button");
    await pause();

    expect(record).toHaveBeenCalledOnce();
    expect(campaign(app).history).toHaveLength(1);
    expect(modalCount()).toBe(0);
    await expectOn(app, "debrief");
  });
});
