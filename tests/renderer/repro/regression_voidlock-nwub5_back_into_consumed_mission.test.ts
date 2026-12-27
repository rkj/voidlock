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
  report,
  expectOn,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-nwub5: Back re-entered a finished mission", () => {
  it("leaves the debrief for the main menu, and Back stays out of the mission", async () => {
    app = await newApp();
    click("#btn-menu-custom");
    nav(app).switchScreen("mission");
    nav(app).switchScreenWithArgs({ id: "debrief", showArgs: [report()] });
    await pause();

    press("Escape");
    await pause(60);
    await expectOn(app, "main-menu");
  });
});
