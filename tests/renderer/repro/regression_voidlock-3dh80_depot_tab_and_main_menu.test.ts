/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  click,
  pause,
  nav,
  startCampaign,
  campaign,
  openNode,
  expectOn,
  modalCount,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

const tab = (id: string) => click(`#screen-campaign-shell .shell-tab[data-id="${id}"]`);
const used = () => campaign(app).history.map((entry) => entry.nodeId);

async function inDepot() {
  app = await newApp();
  startCampaign(app);
  click("#btn-menu-campaign");
  const shop = openNode(app, "Shop");
  nav(app).onCampaignNodeSelect(shop);
  await pause();
  return shop;
}

describe("a depot is used up only on a yes (voidlock-3dh80)", () => {
  it.each([["from the depot", null], ["from another tab of the depot", "engineering"]])(
    "asks when the Sector Grid tab is pressed %s",
    async (_name, via) => {
      const shop = await inDepot();
      if (via) {
        tab(via);
        await pause();
      }
      tab("sector-map");
      await pause(60);
      expect(modalCount()).toBe(1);
      expect(used()).toEqual([]);

      click(".modal-buttons .primary-button");
      await pause(60);
      await expectOn(app, "campaign");
      expect(used()).toEqual([shop.id]);
    },
  );

  it("stays on a no", async () => {
    await inDepot();
    tab("sector-map");
    await pause(60);
    click(".modal-buttons .secondary-button, .modal-buttons button:not(.primary-button)");
    await pause(60);
    await expectOn(app, "equipment");
    expect(used()).toEqual([]);
  });

  it("opens the depot again after Main Menu then Campaign", async () => {
    const shop = await inDepot();
    click("#screen-campaign-shell .shell-menu-button");
    await pause();
    click("#btn-menu-campaign");
    await pause(60);
    await expectOn(app, "equipment");
    expect(used()).toEqual([]);

    // After reopening it, confirm its exit to use it up.
    click('#screen-equipment [data-focus-id="btn-back"]');
    click(".modal-buttons .primary-button");
    await pause(60);
    await expectOn(app, "campaign");
    expect(used()).toEqual([shop.id]);
  });
});
