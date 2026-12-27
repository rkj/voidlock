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
  modalCount,
} from "../navigation/harness";
import { describe, it, expect, afterEach, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-pff82: keys reached the screen under a dialog", () => {
  async function onStatistics() {
    app = await newApp();
    click("#btn-menu-statistics");
    await pause();
  }

  it("does not navigate under a dialog", async () => {
    await onStatistics();
    void app.registry.modalService.alert("test");

    press("q");
    await pause();

    expect(modalCount()).toBe(1);
    await expectOn(app, "statistics");
  });

  it("does not navigate under the keyboard help", async () => {
    await onStatistics();
    press("?");

    press("q");
    await pause();

    await expectOn(app, "statistics");
  });

  it("does not navigate or toggle pause under a blocking advisor message", async () => {
    await onStatistics();
    const toggle = vi.spyOn(app.registry.uiOrchestrator, "togglePause");
    app.AdvisorOverlay.showMessage({ id: "test", title: "t", text: "t", blocking: true });

    press("Escape");
    press("q");
    await pause();

    expect(document.querySelector(".advisor-modal-backdrop")).not.toBeNull();
    expect(toggle).not.toHaveBeenCalled();
    await expectOn(app, "statistics");
  });

  it("leaves a game the player had paused paused after the message", async () => {
    await onStatistics();
    vi.mocked(app.registry.gameClient.getIsPaused).mockReturnValue(true);
    app.AdvisorOverlay.showMessage({ id: "test", title: "t", text: "t", blocking: true });

    click(".advisor-modal-backdrop .advisor-btn");

    expect(app.registry.gameClient.unfreezeAfterDialog).not.toHaveBeenCalled();
  });
});
