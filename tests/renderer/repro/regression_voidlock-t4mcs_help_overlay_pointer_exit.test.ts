/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  press,
  click,
  expectOn,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-t4mcs: the keyboard help had no pointer exit", () => {
  it("closes on click", async () => {
    app = await newApp();
    press("?");
    const overlay = document.getElementById("keyboard-help-overlay");
    expect(overlay?.style.display).toBe("flex");

    click("#keyboard-help-overlay");

    expect(overlay?.style.display).toBe("none");
    await expectOn(app, "main-menu");
  });
});
