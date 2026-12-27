/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  click,
  press,
  pause,
  expectOn,
  historyIds,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-46rz1: browser Back was a new forward step", () => {
  it("does not let in-app Back return to the screen just left", async () => {
    app = await newApp();
    click("#btn-menu-statistics");
    click('#screen-campaign-shell .shell-tab[data-id="engineering"]');
    await pause();

    window.history.back();
    await pause(60);
    await expectOn(app, "statistics");
    expect(historyIds(app)).toEqual(["main-menu"]);

    press("Escape");
    await pause(60);
    await expectOn(app, "main-menu");
  });
});
