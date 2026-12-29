// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { closeApp, newApp } from "../navigation/harness";
import { enemy, state } from "../visuals/enemyScene";
import { EnemyType } from "@src/shared/types";

let app: GameApp;
afterEach(() => closeApp(app));

it("voidlock-xino3: first contact uses a timed notice with a single sentence of behavior", async () => {
  app = await newApp();
  const hold = vi.spyOn(app.registry.gameClient, "holdForDialog");
  app.registry.hudManager.update(state({
    enemies: [
      enemy("new", EnemyType.AcidMarksman, { x: 2.5, y: 1.5 }),
      enemy("other", EnemyType.Lurker, { x: 3.5, y: 1.5 }),
    ],
  }), null);
  const notices = document.querySelectorAll<HTMLButtonElement>(".advisor-contact-container button.advisor-toast");
  expect(notices).toHaveLength(2);
  const [notice, remaining] = notices;

  expect(notice?.textContent).toContain("New contact: Acid Marksman. It shows a dashed aim line before firing.");
  expect(notice?.textContent).not.toContain("Move out of range");
  expect(remaining.textContent).toContain("New contact: Lurker.");
  notice.click();
  expect(notice.isConnected).toBe(false);
  expect(remaining.isConnected).toBe(true);
  expect(hold).not.toHaveBeenCalled();
});
