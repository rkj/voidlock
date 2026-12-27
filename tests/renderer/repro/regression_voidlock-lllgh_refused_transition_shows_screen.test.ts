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
  nav,
  screens,
  displayedScreens,
  screenContexts,
} from "../navigation/harness";
import { describe, it, expect, afterEach, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-lllgh: a refused transition still swapped screens", () => {
  it("leaves the displayed screen and its handlers alone", async () => {
    app = await newApp();
    startCampaign(app);
    click("#btn-menu-campaign");
    campaign(app).status = "Victory";
    nav(app).onShowSummary();
    await pause();
    vi.spyOn(console, "error").mockImplementation(() => {});

    nav(app).switchScreen("settings");

    expect(screens(app).getCurrentScreen()).toBe("campaign-summary");
    expect(displayedScreens()).toEqual(["campaign-summary"]);
    expect(screenContexts(app)).toEqual(["campaign-summary"]);
  });
});
