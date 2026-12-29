/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { createMockGameState, createMockUnit } from "@tests/helpers/MockFactory";
import { MissionType, UnitState, type GameState } from "@src/shared/types";
import { campaign, closeApp, expectOn, nav, newApp, openNode, simulation, startCampaign } from "@tests/renderer/navigation/harness";

let app: GameApp;
afterEach(() => closeApp(app));

it("voidlock-nyj2g and voidlock-ec9c6: Orientation explains the rescue and shows the actual award", async () => {
  app = await newApp();
  startCampaign(app, false);
  const node = openNode(app);
  node.missionType = MissionType.Prologue;
  nav(app).onCampaignNodeSelect(node);
  app.registry.missionRunner.launchMission();

  const update = simulation.calls.onStateUpdate.mock.calls.at(-1)?.[0] as (state: GameState) => void;
  const final = createMockGameState({
    missionType: MissionType.Prologue,
    status: "Won",
    units: [createMockUnit({ state: UnitState.Extracted })],
  });
  final.stats.prologueRescues = 1;
  final.stats.scrapGained = 125;
  const originalScrap = campaign(app).scrap;
  update(final);

  await expectOn(app, "debrief");
  expect(document.querySelector(".debrief-loss-note")?.textContent).toContain("medical intervention");
  expect(document.querySelector(".debrief-death")).toBeNull();
  expect(document.querySelector(".advisor-toast")?.textContent).toContain("+125 credits");
  expect(campaign(app).scrap - originalScrap).toBe(125);
});
