/**
 * @vitest-environment jsdom
 *
 * voidlock-66lbf: the global pause shortcut consumed Space everywhere, so a
 * focused menu button was never activated by it.
 */
import {
  newApp,
  closeApp,
  press,
  click,
  simulation,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

function focused(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`Nothing matches ${selector}`);
  element.focus();
  return element;
}

/** Presses Space and reports whether the browser may still act on the key. */
function pressSpace(element: HTMLElement): boolean {
  const event = new KeyboardEvent("keydown", {
    key: " ",
    code: "Space",
    bubbles: true,
    cancelable: true,
  });
  element.dispatchEvent(event);
  return !event.defaultPrevented;
}

describe("Space on a focused control", () => {
  let app: GameApp;
  afterEach(async () => {
    await closeApp(app);
  });

  it("is left to a menu button, so that it clicks", async () => {
    app = await newApp();

    const allowed = pressSpace(focused("#btn-menu-campaign"));

    expect(allowed).toBe(true);
    expect(simulation.calls.togglePause?.mock.calls ?? []).toHaveLength(0);
  });

  it("reaches a card that handles the key itself", async () => {
    app = await newApp();
    click("#btn-menu-campaign");
    const cards = document.querySelectorAll<HTMLElement>(".difficulty-card");
    const other = Array.from(cards).find((c) => !c.classList.contains("selected"));
    if (!other) throw new Error("No unselected difficulty card");

    other.focus();
    press(" ", { code: "Space" });

    expect(other.classList.contains("selected")).toBe(true);
  });

  it("still pauses when nothing is focused", async () => {
    app = await newApp();

    const allowed = pressSpace(document.body);

    expect(allowed).toBe(false);
    expect(simulation.calls.togglePause).toHaveBeenCalled();
  });
});
