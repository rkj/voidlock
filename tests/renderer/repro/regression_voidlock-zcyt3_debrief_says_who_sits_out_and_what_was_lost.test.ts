// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { DebriefScreen, type CampaignLoss } from "@src/renderer/screens/DebriefScreen";
import type { MissionReport, SoldierMissionResult } from "@src/shared/campaign_types";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { stubCanvasGetContext } from "@tests/helpers/CanvasStub";
import { useStandardLocale } from "../i18n/test_helpers";

const soldier = (over: Partial<SoldierMissionResult>): SoldierMissionResult => ({
  soldierId: "s1",
  name: "Voq",
  xpBefore: 0,
  xpGained: 0,
  kills: 0,
  promoted: false,
  status: "Healthy",
  ...over,
});

const report = (result: "Won" | "Lost", soldierResults: SoldierMissionResult[]): MissionReport => ({
  nodeId: "node-1",
  seed: 1,
  result,
  aliensKilled: 0,
  scrapGained: 0,
  intelGained: 0,
  timeSpent: 1000,
  soldierResults,
});

function show(r: MissionReport, loss?: CampaignLoss, restored = false) {
  document.body.innerHTML = '<div id="screen-debrief"></div>';
  stubCanvasGetContext();
  const screen = new DebriefScreen({
    containerId: "screen-debrief",
    gameClient: new Proxy({}, { get: () => vi.fn() }) as never,
    themeManager: new Proxy({}, { get: () => vi.fn() }) as never,
    assetManager: {} as never,
    inputDispatcher: { pushContext: vi.fn(), popContext: vi.fn() } as never,
    onContinue: vi.fn(),
  });
  screen.show(r, undefined, true, restored, loss);
  return document.getElementById("screen-debrief")!;
}

const text = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const wizard = I18nKeys.screen.campaign.wizard;

describe("debrief: who sits out and why (voidlock-zcyt3)", () => {
  beforeEach(() => useStandardLocale());

  it("says how much health a hurt soldier lost and how long they sit out", () => {
    const el = show(report("Won", [soldier({ status: "Wounded", recoveryTime: 1, healthLost: 40 })]));
    const line = text(el.querySelector(".recovery-text"));
    expect(line).toContain(t(I18nKeys.units.hurt_mission, { lost: 40 }));
    expect(line).toContain(t(I18nKeys.units.recovery_missions, { missions: 1, cost: 50 }));
  });

  it("prints no stray 0 for a soldier with no time to sit out", () => {
    const el = show(report("Won", [soldier({ status: "Wounded", recoveryTime: 0 })]));
    expect(el.querySelector(".recovery-text")).toBeNull();
    expect(text(el.querySelector(".debrief-stats-summary"))).toMatch(/: 0$/);
  });
});

describe("debrief: the VIP is no squad member (voidlock-gfqiv)", () => {
  it("leaves the VIP off the list and out of the count", () => {
    useStandardLocale();
    const el = show(report("Lost", [
      soldier({ status: "Dead" }),
      soldier({ soldierId: "vip-1", name: "Courier", isVip: true, extracted: true }),
    ]));
    expect(text(el)).not.toContain("Courier");
    expect(text(el.querySelector(".debrief-subheader"))).toBe(t(I18nKeys.screen.debrief.subheader_failed));
  });
});

describe("debrief: what a lost mission cost (voidlock-w8yvd)", () => {
  beforeEach(() => useStandardLocale());
  const dead = [soldier({ status: "Dead" })];
  const panel = (el: Element) => text(el.querySelector(".debrief-loss-panel"));

  it.each([
    ["Clone", () => t(wizard.rule_death_revive, { cost: 200 })],
    ["Iron", () => t(wizard.rule_death_permanent)],
  ] as const)("names the fallen and their fate under %s", (deathRule, fate) => {
    const shown = panel(show(report("Lost", dead), { ending: "squad", deathRule }));
    expect(shown).toContain(t(wizard.rule_loss_squad));
    expect(shown).toContain(t(I18nKeys.screen.debrief.loss_dead, { names: "Voq" }));
    expect(shown).toContain(fate());
  });

  it("says the mission can be repeated when nothing is lost", () => {
    const shown = panel(show(report("Lost", dead), { ending: "retry", deathRule: "Simulation" }, true));
    expect(shown).toContain(t(wizard.rule_loss_retry));
    expect(shown).not.toContain("Voq");
  });

  it("says the campaign is over, and offers no revival", () => {
    const shown = panel(show(report("Lost", dead), { ending: "campaign", deathRule: "Iron" }));
    expect(shown).toContain(t(wizard.rule_loss_campaign));
    expect(shown).not.toContain(t(wizard.rule_death_permanent));
  });

  it("says nobody was killed when everyone got out", () => {
    const shown = panel(show(report("Lost", [soldier({ extracted: true })]), { ending: "squad", deathRule: "Clone" }));
    expect(shown).toContain(t(I18nKeys.screen.debrief.loss_none));
  });

  it("is absent after a won mission", () => {
    expect(show(report("Won", dead)).querySelector(".debrief-loss-panel")).toBeNull();
  });
});

describe("debrief: experience within the current grade (voidlock-eot8v)", () => {
  beforeEach(() => useStandardLocale());

  it("counts from the new grade after a promotion", () => {
    const el = show(report("Won", [soldier({ xpBefore: 90, xpGained: 70, promoted: true, newLevel: 2 })]));
    expect(text(el)).toContain(t(I18nKeys.units.xp_progress, { xpAfter: 60, nextLevelThreshold: 150 }));
    expect(text(el)).not.toContain("160 / 100");
    expect(text(el.querySelector(".promo-text"))).toContain(t(I18nKeys.units.level_up));
  });

  it("names the top grade, which has no next one", () => {
    const el = show(report("Won", [soldier({ xpBefore: 1200, xpGained: 30 })]));
    expect(text(el)).toContain(t(I18nKeys.units.xp_max, { xp: 1230 }));
  });
});
