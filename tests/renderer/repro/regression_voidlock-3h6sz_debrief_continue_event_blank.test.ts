/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  click,
  pause,
  startCampaign,
  campaign,
  openNode,
  nav,
  report,
  expectOn,
  modalCount,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-3h6sz: Return opened an event over a blank page", () => {
  it("shows the sector map under the event dialog", async () => {
    app = await newApp();
    startCampaign(app, false);
    const node = openNode(app, "Event");
    campaign(app).history.push({
      nodeId: "done",
      seed: 1,
      result: "Won",
      aliensKilled: 0,
      scrapGained: 0,
      intelGained: 0,
      timeSpent: 0,
      soldierResults: [],
    });
    nav(app).switchScreenWithArgs({ id: "debrief", showArgs: [report(node.id)] });
    await pause();

    click("#screen-debrief .debrief-footer .debrief-button:first-child");
    await pause();

    expect(modalCount()).toBe(1);
    await expectOn(app, "campaign");
  });
});
