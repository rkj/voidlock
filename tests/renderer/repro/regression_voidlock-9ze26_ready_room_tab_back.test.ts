/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  click,
  press,
  pause,
  startCampaign,
  expectOn,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-9ze26: Back from the Ready Room tab left the campaign", () => {
  it("returns to the sector map", async () => {
    app = await newApp();
    startCampaign(app);
    click("#btn-menu-campaign");
    click('#screen-campaign-shell .shell-tab[data-id="ready-room"]');
    await pause();

    press("Escape");
    await pause();

    await expectOn(app, "campaign");
  });
});
