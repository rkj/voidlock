// @vitest-environment jsdom
/**
 * A lost Simulation mission is retried: the squad stays as it was
 * (voidlock-crz6t).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  newApp,
  closeApp,
  startCampaign,
  campaign,
  openNode,
  nav,
  click,
  modalCount,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import { ConfigManager } from "@src/renderer/ConfigManager";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

describe("voidlock-crz6t: a Simulation retry keeps the squad config", () => {
  it("does not drop the soldiers the voided mission lost", async () => {
    app = await newApp();
    startCampaign(app);
    campaign(app).rules.deathRule = "Simulation";
    const node = openNode(app);
    const squad = campaign(app).roster.slice(0, 2);
    const setup = app.registry.missionSetupManager;
    setup.currentCampaignNode = node;
    setup.currentSquad = {
      soldiers: squad.map((s) => ({ id: s.id, name: s.name, archetypeId: s.archetypeId })),
      inventory: {},
    };
    setup.saveCurrentConfig();
    nav(app).switchScreen("mission", true);

    void app.registry.missionRunner.abortMission();
    await vi.waitFor(() => expect(modalCount()).toBe(1));
    click(".modal-backdrop .primary-button");
    await vi.waitFor(() =>
      expect(app.registry.screenManager.getCurrentScreen()).toBe("debrief"),
    );

    const ids = squad.map((s) => s.id);
    expect(setup.currentSquad.soldiers.map((s) => s.id)).toEqual(ids);
    expect(ConfigManager.loadCampaign()?.squadConfig.soldiers.map((s) => s.id)).toEqual(ids);
  });
});
