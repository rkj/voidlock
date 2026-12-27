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

describe("regression voidlock-b5imh: Escape was ignored on a focused checkbox", () => {
  it("leaves the new campaign wizard", async () => {
    app = await newApp();
    click("#btn-menu-campaign");
    const checkbox = document.querySelector<HTMLInputElement>(
      '#screen-campaign input[type="checkbox"]',
    );
    expect(checkbox).not.toBeNull();
    checkbox?.focus();

    press("Escape");
    await pause();

    await expectOn(app, "main-menu");
  });
});
