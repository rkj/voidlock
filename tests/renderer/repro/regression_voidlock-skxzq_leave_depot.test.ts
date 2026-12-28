/**
 * Escape and browser Back on a Supply Depot closed it, used the node up and
 * advanced the sector with no question (voidlock-skxzq).
 */
/**
 * @vitest-environment jsdom
 */
import {
  newApp,
  closeApp,
  click,
  press,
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

const cancel = ".modal-buttons button:not(.primary-button)";
const agree = ".modal-buttons .primary-button";

async function inDepot() {
  app = await newApp();
  startCampaign(app);
  click("#btn-menu-campaign");
  const shop = openNode(app, "Shop");
  nav(app).onCampaignNodeSelect(shop);
  await pause();
  await expectOn(app, "equipment");
  return shop.id;
}

const visited = () => campaign(app).history.map((entry) => entry.nodeId);

describe("voidlock-skxzq: leaving a Supply Depot", () => {
  const ways: [string, () => void][] = [
    ["Escape", () => press("Escape")],
    ["browser Back", () => window.history.back()],
  ];

  it.each(ways)("asks first on %s, and Cancel loses nothing", async (_name, back) => {
    await inDepot();
    back();
    await pause(60);

    expect(modalCount()).toBe(1);
    expect(document.querySelector(".modal-window")!.textContent).toContain(
      "Leave the depot? It cannot be reopened.",
    );
    expect(document.activeElement).toBe(document.querySelector(cancel));

    click(cancel);
    await pause(60);
    expect(modalCount()).toBe(0);
    await expectOn(app, "equipment");
    expect(visited()).toEqual([]);

    // It asks every time.
    back();
    await pause(60);
    expect(modalCount()).toBe(1);
  });

  it.each(ways)("leaves on %s once the player agrees", async (_name, back) => {
    const shop = await inDepot();
    back();
    await pause(60);
    click(agree);
    await pause(60);

    await expectOn(app, "campaign");
    expect(visited()).toEqual([shop]);
  });

  it("leaves by the depot's own button without asking", async () => {
    const shop = await inDepot();
    click('[data-focus-id="btn-back"]');
    await pause(60);

    expect(modalCount()).toBe(0);
    await expectOn(app, "campaign");
    expect(visited()).toEqual([shop]);
  });
});
