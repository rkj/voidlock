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
  report,
  expectOn,
} from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { t, setLocale } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

let app: GameApp;
afterEach(async () => {
  setLocale("en-corporate");
  await closeApp(app);
});

const names = () =>
  [...document.querySelectorAll("#screen-equipment .soldier-list-panel .soldier-item .roster-item-header strong")]
    .map((e) => e.textContent);
const text = (selector: string) =>
  (document.querySelector(selector)?.textContent ?? "").replace(/\s+/g, " ");

async function readyRoom(prepare: () => void = () => {}) {
  app = await newApp();
  startCampaign(app);
  prepare();
  click("#btn-menu-campaign");
  nav(app).onCampaignNodeSelect(openNode(app));
  await pause(60);
}

describe("a new soldier takes no one's slot (voidlock-g6pce)", () => {
  it("sends a recruit to the reserve when every slot is taken", async () => {
    await readyRoom();
    const squad = names();
    const size = campaign(app).roster.length;
    expect(squad).toHaveLength(4);

    click('#screen-equipment [data-focus-id="recruit-btn-large"]');
    click('#screen-equipment [data-focus-id="recruit-assault"]');

    expect(campaign(app).roster).toHaveLength(size + 1);
    expect(names()).toEqual(squad);
  });

  it("fills the free slot, whichever is selected", async () => {
    await readyRoom();
    click('#screen-equipment [data-focus-id="remove-soldier-2"]');
    click('#screen-equipment [data-focus-id="soldier-slot-0"]');
    const first = names()[0];

    click('#screen-equipment [data-focus-id="recruit-btn-large"]');
    click('#screen-equipment [data-focus-id="recruit-medic"]');

    expect(names()).toHaveLength(4);
    expect(names()[0]).toBe(first);
  });
});

describe("the ready room says who is out and why (voidlock-zcyt3)", () => {
  it("names a soldier hurt on a mission", async () => {
    let name = "";
    await readyRoom(() => {
      const soldier = campaign(app).roster[0];
      name = soldier.name;
      Object.assign(soldier, { status: "Wounded", woundCause: "Mission", recoveryTime: 1, hp: 40 });
    });
    const out = text("#screen-equipment .sitting-out");
    expect(out).toContain(name);
    expect(out).toContain("40/");
    expect(out).toContain(t(I18nKeys.units.recovery_missions, { missions: 1, cost: 50 }));
  });

  it("shows nothing with everyone fit", async () => {
    await readyRoom();
    expect(document.querySelector("#screen-equipment .sitting-out")).toBeNull();
  });
});

describe("Escape on the debrief is its continue button (voidlock-taden)", () => {
  it.each([
    ["Escape", () => press("Escape")],
    ["the button", () => click("#screen-debrief .debrief-footer .debrief-button")],
  ])("goes on to the map by %s", async (_name, leave) => {
    await readyRoom();
    const node = openNode(app);
    nav(app).switchScreenWithArgs({
      id: "debrief",
      isCampaign: false,
      updateHash: true,
      force: true,
      showArgs: [report(node.id), undefined, true, false],
    });
    await pause(60);
    await expectOn(app, "debrief");
    leave();
    await pause(60);
    await expectOn(app, "campaign");
  });
});

describe("the top bar follows the language at once (voidlock-2yhpq)", () => {
  it("is in Polish as soon as Polish is chosen", async () => {
    app = await newApp();
    startCampaign(app);
    click("#btn-menu-campaign");
    click('#screen-campaign-shell .shell-tab[data-id="settings"]');
    await pause();

    const select = document.querySelector<HTMLSelectElement>("#settings-language");
    if (!select) throw new Error("no language choice");
    select.value = "pl";
    select.dispatchEvent(new Event("change"));

    expect(text(".terminal-title-bar")).toContain(t(I18nKeys.hud.shell.operator_status));

    const bar = text("#campaign-shell-top-bar");
    const total = Math.max(...campaign(app).nodes.map((node) => node.rank)) + 1;
    expect(bar).toContain(t(I18nKeys.hud.shell.sector, { sector: 1, total }));
    expect(bar).not.toContain("Contract");
    expect(bar).not.toContain("Settings");
  });
});
