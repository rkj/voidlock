// @vitest-environment jsdom
/**
 * The roster cap counts the living: the dead do not hide Recruit
 * (voidlock-ed6r5).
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
import { MissionType } from "@src/shared/types";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

async function fullRoster(status: "Dead" | "Healthy") {
  app = await newApp();
  startCampaign(app);
  const state = campaign(app);
  state.scrap = 500;
  const first = state.roster[0];
  while (state.roster.length < CAMPAIGN_DEFAULTS.MAX_ROSTER_SIZE) {
    state.roster.push({ ...structuredClone(first), id: `extra_${state.roster.length}`, status });
  }
}

async function recruitButtons() {
  const found: Record<string, boolean> = {};

  nav(app).onCampaignNodeSelect(openNode(app));
  await expectOn(app, "equipment");
  found.readyRoom = !!document.querySelector("#screen-equipment [data-focus-id='recruit-btn-large']");

  const inspector = new SoldierInspector({
    manager: app.registry.campaignManager,
    modalService: app.registry.modalService,
    onUpdate: vi.fn(),
  });
  inspector.setCampaign(true);
  const details = document.createElement("div");
  details.appendChild(inspector.renderDetails());
  found.inspector = !!details.querySelector("[data-focus-id='recruit-btn-large']");

  Reflect.get(app, "squadBuilder").update({ soldiers: [], inventory: {} }, MissionType.RecoverIntel, true);
  found.squadBuilder = !!document.querySelector(".btn-recruit");
  return found;
}

describe("voidlock-ed6r5: Recruit follows the room on the roster", () => {
  it("is offered when the dead fill the roster", async () => {
    await fullRoster("Dead");
    expect(await recruitButtons()).toEqual({ readyRoom: true, inspector: true, squadBuilder: true });
  });

  it("is hidden when the living fill it", async () => {
    await fullRoster("Healthy");
    expect(await recruitButtons()).toEqual({ readyRoom: false, inspector: false, squadBuilder: false });
  });
});
