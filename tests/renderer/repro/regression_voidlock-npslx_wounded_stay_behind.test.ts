// @vitest-environment jsdom
/**
 * Only healthy soldiers make up the next squad, however the Ready Room is
 * reached, and the wounded can still be healed (voidlock-npslx).
 */
import { describe, it, expect, afterEach } from "vitest";
import {
  newApp,
  closeApp,
  startCampaign,
  campaign,
  openNode,
  nav,
  click,
  expectOn,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import type { CampaignSoldier } from "@src/shared/campaign_types";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

const squadIds = () =>
  app.registry.missionSetupManager.currentSquad.soldiers.map((s) => s.id);

function setStatus(index: number, status: CampaignSoldier["status"]) {
  campaign(app).roster[index].status = status;
}

async function openReadyRoom() {
  nav(app).switchScreen("campaign", true);
  nav(app).onCampaignNodeSelect(openNode(app));
  await expectOn(app, "equipment");
}

describe("voidlock-npslx: the next squad reflects casualties and wounds", () => {
  it("picks only healthy soldiers for a new squad", async () => {
    app = await newApp();
    startCampaign(app);
    setStatus(0, "Wounded");
    setStatus(1, "Dead");
    const [, , third, fourth] = campaign(app).roster;

    await openReadyRoom();

    expect(squadIds()).toEqual([third.id, fourth.id]);
  });

  it("drops a soldier who was wounded since the squad was chosen", async () => {
    app = await newApp();
    startCampaign(app);
    await openReadyRoom();
    const [first, ...others] = squadIds();
    setStatus(0, "Wounded");

    await openReadyRoom();

    expect(squadIds()).not.toContain(first);
    expect(squadIds()).toEqual(others);
  });

  it("refills a squad nobody in can fight", async () => {
    app = await newApp();
    startCampaign(app);
    await openReadyRoom();
    const roster = campaign(app).roster;
    roster.push({ ...structuredClone(roster[0]), id: "reserve" });
    roster.slice(0, 4).forEach((s) => (s.status = "Wounded"));

    await openReadyRoom();

    expect(squadIds()).toEqual(["reserve"]);
  });

  it("still lets the player heal a wounded soldier", async () => {
    app = await newApp();
    startCampaign(app);
    setStatus(0, "Wounded");
    const [first] = campaign(app).roster;
    const scrap = campaign(app).scrap;
    await openReadyRoom();

    click("[data-focus-id='soldier-slot-3']");
    expect(document.querySelector(`[data-focus-id='roster-${first.id}']`)).toBeNull();
    click(`[data-focus-id='heal-${first.id}']`);

    expect(first.status).toBe("Healthy");
    expect(campaign(app).scrap).toBeLessThan(scrap);
    expect(document.querySelector(`[data-focus-id='roster-${first.id}']`)).not.toBeNull();
  });
});
