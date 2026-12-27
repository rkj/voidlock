// @vitest-environment jsdom
/**
 * A node the campaign refuses opens no Ready Room and launches no mission
 * (voidlock-kar9d).
 */
import { describe, it, expect, afterEach } from "vitest";
import {
  newApp,
  closeApp,
  startCampaign,
  campaign,
  openNode,
  nav,
  expectOn,
  simulation,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import { ConfigManager } from "@src/renderer/ConfigManager";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

async function spentNode() {
  app = await newApp();
  startCampaign(app);
  nav(app).switchScreen("campaign", true);
  const node = openNode(app);
  node.status = "Cleared";
  return node;
}

describe("voidlock-kar9d: a refused node selection stops", () => {
  it("does not open the Ready Room", async () => {
    const node = await spentNode();

    nav(app).onCampaignNodeSelect(node);

    await expectOn(app, "campaign");
    expect(app.registry.missionSetupManager.currentCampaignNode).toBeNull();
  });

  it("does not restore the node from the saved setup", async () => {
    const node = await spentNode();
    const setup = app.registry.missionSetupManager;
    setup.currentCampaignNode = node;
    setup.saveCurrentConfig();
    setup.currentCampaignNode = null;
    expect(ConfigManager.loadCampaign()?.campaignNodeId).toBe(node.id);

    expect(setup.rehydrateCampaignNode()).toBe(false);
    expect(setup.currentCampaignNode).toBeNull();
  });

  it("does not launch a mission there", async () => {
    const node = await spentNode();
    const [soldier] = campaign(app).roster;
    const setup = app.registry.missionSetupManager;
    setup.currentCampaignNode = node;
    setup.currentSquad = {
      soldiers: [{ id: soldier.id, name: soldier.name, archetypeId: soldier.archetypeId }],
      inventory: {},
    };

    app.registry.missionRunner.launchMission();

    await expectOn(app, "campaign");
    expect(simulation.calls.init).toBeUndefined();
  });
});
