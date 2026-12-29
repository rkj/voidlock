/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { click, closeApp, newApp } from "@tests/renderer/navigation/harness";

let app: GameApp;
afterEach(() => closeApp(app));

it("voidlock-26y0x.10: advisor messages hold the engine and restore speed on acknowledgement", async () => {
  app = await newApp();
  const restoreSpeed = vi.fn();
  vi.mocked(app.registry.gameClient.holdForDialog).mockReturnValue(restoreSpeed);
  app.AdvisorOverlay.showMessage({ id: "observe", text: "Observe", blocking: true });

  expect(app.registry.gameClient.holdForDialog).toHaveBeenCalledOnce();
  expect(restoreSpeed).not.toHaveBeenCalled();
  click(".advisor-btn");

  expect(restoreSpeed).toHaveBeenCalledOnce();
});
