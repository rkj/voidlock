// @vitest-environment jsdom
/**
 * The mission briefing printed the difficulty's internal id, so a campaign
 * started on the "Hard" card read "Standard", which is another card's name
 * (voidlock-ok55b). Each card also has to start the preset its rules describe.
 */
import {
  newApp,
  closeApp,
  campaign,
  openNode,
  click,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;

const CARDS = [
  { card: 0, deathRule: "Simulation", scrap: 1000 },
  { card: 1, deathRule: "Clone", scrap: 600 },
  { card: 2, deathRule: "Iron", scrap: 400 },
  { card: 3, deathRule: "Iron", scrap: 200 },
];

describe("voidlock-ok55b: the difficulty cards", () => {
  afterEach(async () => {
    await closeApp(app);
  });

  it.each(CARDS)("card $card starts its rules and is named the same in the briefing", async (wanted) => {
    app = await newApp();
    click("#btn-menu-campaign");
    const card = document.querySelectorAll<HTMLElement>(".difficulty-card")[wanted.card];
    const name = card.querySelector("h3")?.textContent ?? "";
    card.click();
    const skip = document.querySelector<HTMLInputElement>("#campaign-skip-prologue");
    if (skip && !skip.checked) skip.click();
    click('[data-focus-id="btn-start-campaign"]');

    expect(campaign(app).rules.deathRule).toBe(wanted.deathRule);
    expect(campaign(app).scrap).toBe(wanted.scrap);
    openNode(app);
    click(".campaign-node.accessible");
    expect(name).not.toBe("");
    expect(document.getElementById("mission-setup-context")?.textContent).toContain(name);
  });
});
