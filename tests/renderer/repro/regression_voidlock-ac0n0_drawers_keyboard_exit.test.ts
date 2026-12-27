/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  press,
  pause,
  nav,
  modalCount,
  expectOn,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-ac0n0: the side drawers had no keyboard exit", () => {
  it.each(["Escape", "q"])("%s closes an open drawer and nothing else", async (key) => {
    app = await newApp();
    nav(app).switchScreen("mission");
    const panel = document.getElementById("right-panel");
    panel?.classList.add("active");

    press(key);
    await pause();

    expect(panel?.classList.contains("active")).toBe(false);
    expect(modalCount()).toBe(0);
    await expectOn(app, "mission");
  });
});
