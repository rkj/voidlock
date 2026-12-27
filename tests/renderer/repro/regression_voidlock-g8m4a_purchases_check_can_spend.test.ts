// @vitest-environment jsdom
/**
 * Gear and supplies cannot be bought with the Credits that are the only way
 * left to field a soldier, and say so (voidlock-g8m4a).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  newApp,
  closeApp,
  startCampaign,
  campaign,
  openNode,
  nav,
  expectOn,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import { SoldierInspector } from "@src/renderer/ui/SoldierInspector";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import { ItemLibrary } from "@src/shared/types";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

/** Everyone is wounded and the Credits just cover healing one of them. */
async function lastCredits(price: number) {
  app = await newApp();
  startCampaign(app);
  const state = campaign(app);
  state.nodes.forEach((n) => (n.type = "Combat"));
  state.roster.forEach((s) => (s.status = "Wounded"));
  state.scrap = CAMPAIGN_DEFAULTS.HEAL_COST + price - 1;
  return state;
}

describe("voidlock-g8m4a: purchases check canSpend", () => {
  it("disables the supply button and says why", async () => {
    const price = ItemLibrary.frag_grenade.cost;
    const state = await lastCredits(price);
    nav(app).onCampaignNodeSelect(openNode(app));
    await expectOn(app, "equipment");
    // The supplies panel shows beside a filled slot.
    const [soldier] = state.roster;
    Reflect.get(app, "equipmentScreen").updateConfig({
      soldiers: [{ id: soldier.id, name: soldier.name, archetypeId: soldier.archetypeId }],
      inventory: {},
    });

    const plus = document.querySelector<HTMLButtonElement>("[data-focus-id='supply-plus-frag_grenade']");
    expect(plus?.disabled).toBe(true);
    expect(plus?.title).toContain("needed to field");
    plus?.click();
    expect(state.scrap).toBe(CAMPAIGN_DEFAULTS.HEAL_COST + price - 1);
  });

  it("disables the armory item and says why", async () => {
    const price = ItemLibrary.combat_boots.cost;
    const state = await lastCredits(price);
    const onUpdate = vi.fn();
    const inspector = new SoldierInspector({
      manager: app.registry.campaignManager,
      modalService: app.registry.modalService,
      onUpdate,
    });
    inspector.setCampaign(true);
    const soldier = state.roster[0];
    soldier.equipment.feet = undefined;
    inspector.setSoldier({ id: soldier.id, archetypeId: soldier.archetypeId });
    const armory = document.createElement("div");
    armory.appendChild(inspector.renderArmory());

    const item = armory.querySelector<HTMLElement>("[data-focus-id='armory-item-combat_boots']");
    expect(item?.classList.contains("disabled")).toBe(true);
    expect(item?.title).toContain("needed to field");
    item?.click();
    expect(onUpdate).not.toHaveBeenCalled();
  });
});
