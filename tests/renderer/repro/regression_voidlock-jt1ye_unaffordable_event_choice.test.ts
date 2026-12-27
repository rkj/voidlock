/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  pause,
  press,
  nav,
  modalCount,
  startCampaign,
  openNode,
  campaign,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { PRNG } from "@src/shared/PRNG";
import { CampaignEvents } from "@src/content/CampaignEvents";

let app: GameApp;
afterEach(() => closeApp(app));

/** A map seed whose event is the one with a 50 Credit choice. */
function paidEventSeed() {
  const paid = CampaignEvents.findIndex((e) => e.choices.some((c) => c.cost));
  let seed = 1;
  while (Math.floor(new PRNG(seed).next() * CampaignEvents.length) !== paid) {
    seed++;
  }
  return seed;
}

const choices = () => [
  ...document.querySelectorAll<HTMLButtonElement>(".event-choice-button"),
];

describe("regression voidlock-jt1ye: an unaffordable event choice threw", () => {
  async function atPaidEvent(scrap: number) {
    app = await newApp();
    startCampaign(app);
    campaign(app).scrap = scrap;
    nav(app).switchScreen("campaign", true);
    const node = openNode(app, "Event");
    node.mapSeed = paidEventSeed();
    nav(app).onCampaignNodeSelect(node);
    await pause();
    return node;
  }

  it("shows it as unavailable and keeps the dialog and the credits", async () => {
    const node = await atPaidEvent(49);
    const [buy, leave] = choices();

    expect(buy.disabled).toBe(true);
    expect(leave.disabled).toBe(false);
    // Keyboard focus starts on a choice that can be taken.
    expect(document.activeElement).toBe(leave);
    buy.click();
    await pause();

    expect(modalCount()).toBe(1);
    expect(campaign(app).scrap).toBe(49);
    expect(node.status).toBe("Accessible");

    press("Escape");
    await pause();
    expect(modalCount()).toBe(0);
  });

  it("can be taken with enough credits", async () => {
    await atPaidEvent(50);
    const [buy] = choices();

    expect(buy.disabled).toBe(false);
    buy.click();
    await pause();

    expect(campaign(app).scrap).toBe(0);
  });
});
