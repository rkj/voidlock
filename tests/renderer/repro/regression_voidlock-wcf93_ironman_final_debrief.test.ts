/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { asUnitId, EnemyType, MissionType, UnitState, type GameState } from "@src/shared/types";
import { createMockGameState, createMockUnit } from "@tests/helpers/MockFactory";
import { campaign, click, closeApp, expectOn, nav, newApp, openNode, simulation, startCampaign } from "@tests/renderer/navigation/harness";

let app: GameApp;
afterEach(() => closeApp(app));

it("voidlock-wcf93: Ironman loss shows the final killer before the contract summary", async () => {
  app = await newApp();
  startCampaign(app);
  campaign(app).rules.difficulty = "Ironman";
  click("#btn-menu-campaign");
  const node = openNode(app);
  node.missionType = MissionType.RecoverIntel;
  nav(app).onCampaignNodeSelect(node);
  app.registry.missionRunner.launchMission();

  const update = simulation.calls.onStateUpdate.mock.calls.at(-1)?.[0] as (state: GameState) => void;
  const soldier = campaign(app).roster[0];
  update(createMockGameState({
    missionType: MissionType.RecoverIntel,
    status: "Lost",
    units: [createMockUnit({
      id: asUnitId(soldier.id), name: soldier.name, hp: 0, state: UnitState.Dead,
      killedBy: EnemyType.XenoMite, diedAt: 26000,
    })],
  }));

  await expectOn(app, "debrief");
  expect(document.querySelector(".debrief-death")?.textContent).toContain("Xeno Mite");
  expect(document.querySelector(".debrief-footer button")?.textContent).toContain("Contract Summary");
  click(".debrief-footer button");
  await expectOn(app, "campaign-summary");
});
