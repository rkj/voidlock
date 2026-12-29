// @vitest-environment jsdom
import {
  campaign,
  click,
  closeApp,
  expectOn,
  nav,
  newApp,
  openNode,
  simulation,
  startCampaign,
} from "../navigation/harness";
import { afterEach, expect, it, vi } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { ConfigManager } from "@src/renderer/ConfigManager";
import { CampaignEvents } from "@src/content/CampaignEvents";
import { EventManager } from "@src/engine/campaign/EventManager";
import { PRNG } from "@src/shared/PRNG";
import { MissionType } from "@src/shared/types";

let app: GameApp;
afterEach(async () => {
  await closeApp(app);
});

it.each([
  { setup: "fresh", savedGrowth: undefined, expectedGrowth: 0.5 },
  { setup: "saved", savedGrowth: 1, expectedGrowth: 1 },
])("uses $expectedGrowth wave growth for a $setup custom mission", async ({
  savedGrowth,
  expectedGrowth,
}) => {
  app = await newApp();
  if (savedGrowth !== undefined) {
    ConfigManager.saveCustom({ ...ConfigManager.getDefault(), enemyGrowthPerMission: savedGrowth });
  }

  click("#btn-menu-custom");
  await expectOn(app, "mission-setup");
  expect(document.querySelector<HTMLInputElement>("#map-enemy-growth")?.valueAsNumber)
    .toBe(expectedGrowth);

  click("#screen-mission-setup #btn-launch-mission");
  await expectOn(app, "mission");
  expect(simulation.calls.init).toHaveBeenCalledWith(expect.objectContaining({
    enemyGrowthPerMission: expectedGrowth,
  }));
});

it("passes the rescue-beacon ambush node into mission tuning at launch", async () => {
  app = await newApp();
  startCampaign(app);
  click("#btn-menu-campaign");
  const node = openNode(app, "Event");
  const beacon = CampaignEvents.find((event) => event.id === "distress_signal")!;
  const prng = new PRNG(1);
  vi.spyOn(prng, "next").mockReturnValue(0);
  const result = new EventManager().applyEventChoice({
    state: campaign(app),
    nodeId: node.id,
    choice: beacon.choices[0],
    prng,
  });
  expect(result.ambush).toBe(true);

  nav(app).onCampaignNodeSelect(node);
  await expectOn(app, "equipment");
  app.registry.missionRunner.launchMission();
  await expectOn(app, "mission");
  expect(simulation.calls.init).toHaveBeenCalledWith(expect.objectContaining({
    campaignNodeId: node.id,
    missionType: MissionType.DestroyHive,
    tuning: expect.objectContaining({ eventAmbush: true }),
  }));
});
