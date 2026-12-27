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
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-kjlh6: a refused Back consumed history", () => {
  it("goes back one level at a time from custom setup, statistics, settings", async () => {
    app = await newApp();
    click("#btn-menu-custom");
    click('#screen-campaign-shell .shell-tab[data-id="stats"]');
    click('#screen-campaign-shell .shell-tab[data-id="settings"]');
    await pause();

    press("Escape");
    await pause();
    await expectOn(app, "statistics");
    press("Escape");
    await pause();
    await expectOn(app, "mission-setup");
    press("Escape");
    await pause();
    await expectOn(app, "main-menu");
  });
});
