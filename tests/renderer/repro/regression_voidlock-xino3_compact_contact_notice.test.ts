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
    enemies: [enemy("new", EnemyType.AcidMarksman, { x: 2.5, y: 1.5 })],
  }), null);
  const notice = document.querySelector('.advisor-toast[data-msg-id^="new-contact-"]');
  expect(notice?.textContent).toContain("New contact: Acid Marksman. It shows a dashed aim line before firing.");
  expect(notice?.textContent).not.toContain("Move out of range");
  expect(notice?.querySelector("button")).toBeNull();
  expect(hold).not.toHaveBeenCalled();
});
