/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  click,
  press,
  pause,
  startCampaign,
} from "../navigation/harness";
import { describe, it, expect, afterEach, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

describe("regression voidlock-0ibt4: hiding an unused Ready Room saved it", () => {
  it("writes no squad or equipment while moving between other screens", async () => {
    app = await newApp();
    startCampaign(app);
    const assign = vi.spyOn(app.registry.campaignManager, "assignEquipment");
    const squad = app.registry.missionSetupManager.currentSquad;
    const save = vi.spyOn(app.registry.missionSetupManager, "saveCurrentConfig");

    for (const button of ["#btn-menu-statistics", "#btn-menu-engineering", "#btn-menu-settings"]) {
      click(button);
      press("Escape");
      await pause();
    }

    expect(assign).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(app.registry.missionSetupManager.currentSquad).toBe(squad);
  });
});
