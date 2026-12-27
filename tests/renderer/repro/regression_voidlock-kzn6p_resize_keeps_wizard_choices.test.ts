/**
 * @vitest-environment jsdom
 *
 * voidlock-kzn6p: a resize (or a phone rotation) rebuilt the new-campaign
 * wizard and reset every choice to its default.
 */
import { newApp, closeApp, click, pause } from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

function control<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Nothing matches ${selector}`);
  return element;
}

describe("Resizing on the new campaign wizard", () => {
  let app: GameApp;
  afterEach(async () => {
    await closeApp(app);
  });

  it("keeps the chosen options", async () => {
    app = await newApp();
    click("#btn-menu-campaign");
    const card = Array.from(document.querySelectorAll<HTMLElement>(".difficulty-card"))
      .findIndex((c) => !c.classList.contains("selected"));
    document.querySelectorAll<HTMLElement>(".difficulty-card")[card]?.click();
    control<HTMLSelectElement>("#campaign-duration").value = "1.0";

    window.dispatchEvent(new Event("resize"));
    await pause(250);

    expect(control<HTMLSelectElement>("#campaign-duration").value).toBe("1.0");
    const selected = document.querySelectorAll(".difficulty-card")[card];
    expect(selected?.classList.contains("selected")).toBe(true);
  });
});
