/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { campaign, closeApp, nav, newApp, report, startCampaign } from "@tests/renderer/navigation/harness";

let app: GameApp;
afterEach(() => closeApp(app));

it.each([["Standard", "Operations Won:", "1"], ["Ironman", "Operations Finalized:", "2"]] as const)(
  "voidlock-xt33f: the %s summary counts the reports named by its label",
  async (difficulty, label, count) => {
    app = await newApp();
    startCampaign(app);
    const state = campaign(app);
    state.rules.difficulty = difficulty;
    const [combat, elite, shop, event] = state.nodes;
    combat.type = "Combat";
    elite.type = "Elite";
    shop.type = "Shop";
    event.type = "Event";
    state.history = [
      report(combat.id),
      { ...report(elite.id), result: "Lost" },
      report(shop.id),
      report(event.id),
    ];
    nav(app).switchScreenWithArgs({ id: "campaign-summary", force: true, showArgs: [state] });
    const row = Array.from(document.querySelectorAll(".summary-stat-row"))
      .find((element) => element.firstElementChild?.textContent === label);
    expect(row?.lastElementChild?.textContent).toBe(count);
  },
);
