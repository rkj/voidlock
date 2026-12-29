// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { campaign, click, closeApp, newApp, report } from "../navigation/harness";

let app: GameApp;
afterEach(() => closeApp(app));

it("voidlock-kausj: a revival card names the latest death and its sector", async () => {
  app = await newApp();
  app.registry.campaignManager.startNewCampaign({
    seed: 7, difficulty: "Clone", overrides: { skipPrologue: true },
  });
  const state = campaign(app);
  const soldier = state.roster[0];
  soldier.status = "Dead";
  const death = (cause: string, at: number) => ({
    soldierId: soldier.id, xpBefore: 0, xpGained: 0, kills: 0, promoted: false,
    status: "Dead" as const, killedBy: cause, diedAt: at,
  });
  const node = state.nodes.find((entry) => entry.rank === 1)!;
  state.history.push(
    { ...report(state.nodes[0].id), soldierResults: [death("acid-marksman", 7000)] },
    { ...report(node.id), soldierResults: [death("lurker", 3000)] },
  );
  click("#btn-menu-campaign");
  click(".shell-tab[data-id='ready-room']");
  click("[data-focus-id='btn-revive-large']");
  const card = document.querySelector(`[data-focus-id="revive-${soldier.id}"]`);
  expect(card?.textContent).toContain("Killed by Lurker at 00:03");
  expect(card?.textContent).toContain("Sector 2 of");
});
