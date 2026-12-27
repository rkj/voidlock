/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  press,
  pause,
  click,
  nav,
  modalCount,
} from "../navigation/harness";
import { describe, it, expect, afterEach, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-ta2hl: abort could be asked twice or too late", () => {
  async function inMission() {
    app = await newApp();
    nav(app).switchScreen("mission");
  }

  it("queues no second dialog", async () => {
    await inMission();
    void app.registry.missionRunner.abortMission();
    void app.registry.missionRunner.abortMission();

    press("Escape");
    await pause();

    expect(modalCount()).toBe(0);
  });

  it("does nothing when the mission ended while the dialog was open", async () => {
    await inMission();
    const abort = vi.spyOn(app.registry.missionCoordinator, "abortMission");
    void app.registry.missionRunner.abortMission();
    Reflect.set(app.registry.missionCoordinator, "debriefShown", true);

    click(".modal-buttons .primary-button");
    await pause();

    expect(abort).not.toHaveBeenCalled();
  });
});
