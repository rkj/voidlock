// @vitest-environment jsdom
/**
 * The starting kit cost nothing, yet each unit taken out of it paid Credits
 * back (voidlock-s2rdv). A refund returns only what was paid.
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
import { ConfigManager } from "@src/renderer/ConfigManager";
import { ItemLibrary } from "@src/shared/types";
import type { SquadConfig } from "@src/shared/types";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

const price = ItemLibrary.frag_grenade.cost;
const minus = () => click("[data-focus-id='supply-minus-frag_grenade']");
const plus = () => click("[data-focus-id='supply-plus-frag_grenade']");
/** The squad as the screen holds it; it is written back when the screen closes. */
const squad = (): SquadConfig => Reflect.get(Reflect.get(app, "equipmentScreen"), "config");
const supplies = () => squad().inventory;

/** The Ready Room of a new campaign, with the supplies panel showing. */
async function readyRoom(inventory?: Record<string, number>) {
  app = await newApp();
  startCampaign(app);
  nav(app).onCampaignNodeSelect(openNode(app));
  await expectOn(app, "equipment");
  if (inventory) {
    const [soldier] = campaign(app).roster;
    Reflect.get(app, "equipmentScreen").updateConfig({
      soldiers: [{ id: soldier.id, name: soldier.name, archetypeId: soldier.archetypeId }],
      inventory,
    });
  }
}

describe("voidlock-s2rdv: supply refunds", () => {
  it("pays nothing for the free starting kit", async () => {
    await readyRoom();
    const before = campaign(app).scrap;
    expect(supplies().frag_grenade).toBe(2);

    minus();
    minus();

    expect(supplies().frag_grenade).toBe(0);
    expect(campaign(app).scrap).toBe(before);
  });

  it("pays back a unit that was bought, once", async () => {
    await readyRoom();
    const before = campaign(app).scrap;
    minus();
    plus();
    expect(campaign(app).scrap).toBe(before - price);

    minus();
    expect(campaign(app).scrap).toBe(before);
    minus();
    expect(campaign(app).scrap).toBe(before);
  });

  it("counts the free unit as the one used first", async () => {
    await readyRoom();
    minus();
    plus();
    const paid = campaign(app).scrap;
    // A mission used one grenade; the one left is the bought one.
    Reflect.get(app, "equipmentScreen").updateConfig({
      ...squad(),
      inventory: { ...supplies(), frag_grenade: 1 },
    });

    minus();

    expect(campaign(app).scrap).toBe(paid + price);
  });

  it("in a save from before receipts, pays only for units beyond the free kit", async () => {
    await readyRoom({ frag_grenade: 2, medkit: 2 });
    ConfigManager.clearCampaign();
    const before = campaign(app).scrap;

    minus();
    click("[data-focus-id='supply-minus-medkit']");

    // Two grenades are the free kit; one of two medkits was bought.
    expect(campaign(app).scrap).toBe(before + ItemLibrary.medkit.cost);
  });
});
