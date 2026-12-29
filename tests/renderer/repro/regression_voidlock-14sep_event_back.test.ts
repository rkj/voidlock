/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import {
  campaign,
  click,
  closeApp,
  expectOn,
  modalCount,
  nav,
  newApp,
  openNode,
  startCampaign,
} from "../navigation/harness";

let app: GameApp;
afterEach(() => closeApp(app));

describe("voidlock-14sep: backing out of an unresolved event", () => {
  it("dismisses by pointer without spending the node or changing supplies", async () => {
    app = await newApp();
    startCampaign(app);
    click("#btn-menu-campaign");
    const node = openNode(app, "Event");
    const { scrap, intel } = campaign(app);

    nav(app).onCampaignNodeSelect(node);
    expect(modalCount()).toBe(1);
    click(".modal-buttons button");

    expect(modalCount()).toBe(0);
    await expectOn(app, "campaign");
    expect(campaign(app)).toMatchObject({ history: [], scrap, intel });

    nav(app).onCampaignNodeSelect(node);
    expect(modalCount()).toBe(1);
  });
});
