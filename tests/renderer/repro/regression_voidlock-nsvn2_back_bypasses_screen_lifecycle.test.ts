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
  shell,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-nsvn2: Back changed the div but not the screen", () => {
  it("gives the screen returned to its input context and shell tab", async () => {
    app = await newApp();
    click("#btn-menu-statistics");
    click('#screen-campaign-shell .shell-tab[data-id="engineering"]');
    await pause();

    press("Escape");
    await pause();

    await expectOn(app, "statistics");
    expect(shell()).toEqual({ visible: true, tab: "stats" });
  });
});
