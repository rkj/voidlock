// @vitest-environment jsdom
/**
 * Every lost mission was headed "Total Asset Loss", with soldiers listed as
 * functional below it (voidlock-pynjh).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { DebriefScreen } from "@src/renderer/screens/DebriefScreen";
import { GameOverPanel, ObjectivesPanel } from "@src/renderer/ui/panels/HUDPanels";
import type { MissionReport, SoldierMissionResult } from "@src/shared/campaign_types";
import { UnitState } from "@src/shared/types";
import { setLocale, t, I18nKeys } from "@src/renderer/i18n";
import { stubCanvasGetContext } from "@tests/helpers/CanvasStub";
import { createMockGameState, createMockUnit } from "@tests/helpers/MockFactory";

afterEach(() => setLocale("en-corporate"));

const soldier = (id: string, status: "Healthy" | "Dead", extracted: boolean) =>
  ({
    soldierId: id,
    name: id,
    status,
    extracted,
    kills: 0,
    xpBefore: 0,
    xpGained: 0,
    promoted: false,
    recoveryTime: 0,
  }) as Partial<SoldierMissionResult> as SoldierMissionResult;

/** Heading and subheading of the debrief for a lost mission. */
function lost(soldiers: SoldierMissionResult[], squadRestored = false) {
  stubCanvasGetContext();
  document.body.innerHTML = '<div id="screen-debrief"></div>';
  const nothing = vi.fn();
  const screen = new DebriefScreen({
    containerId: "screen-debrief",
    gameClient: new Proxy({}, { get: () => vi.fn(() => 1) }) as never,
    themeManager: { getAssetUrl: () => "", getColor: () => "", getCurrentThemeId: () => "default" } as never,
    assetManager: { iconImages: {}, unitSprites: {}, enemySprites: {}, getMiscSprite: nothing, getIcon: nothing } as never,
    inputDispatcher: { pushContext: nothing, popContext: nothing } as never,
    onContinue: nothing,
  });
  const report: MissionReport = {
    nodeId: "node_1",
    seed: 1,
    result: "Lost",
    aliensKilled: 0,
    scrapGained: 0,
    intelGained: 0,
    timeSpent: 100,
    soldierResults: soldiers,
  };
  screen.show(report, undefined, true, squadRestored);
  return [
    document.querySelector(".debrief-header")?.textContent,
    document.querySelector(".debrief-subheader")?.textContent,
  ];
}

describe("voidlock-pynjh: the heading of a lost mission", () => {
  it("counts the soldiers who got out", () => {
    const [header, sub] = lost([soldier("a", "Healthy", true), soldier("b", "Dead", false), soldier("c", "Healthy", true)]);
    expect(header).toBe("MISSION FAILED");
    expect(sub).toBe("Assets extracted before closure: 2.");
  });

  it("keeps Total Asset Loss for a loss nobody survived", () => {
    const [header, sub] = lost([soldier("a", "Dead", false), soldier("b", "Dead", false)]);
    expect(header).toContain("Total Asset Loss");
    expect(sub).toBe("No asset came back from this operation.");
  });

  it("says nothing was lost where the squad is restored (voidlock-79gay)", () => {
    const [header, sub] = lost([soldier("a", "Healthy", false)], true);
    expect(header).toBe("MISSION FAILED");
    expect(sub).toBe(
      "Nothing is written off: your assets are restored and the operation can be repeated.",
    );
  });

  it("says who was killed and who was left behind (voidlock-zbu82)", () => {
    const killed: SoldierMissionResult = {
      ...soldier("a", "Dead", false),
      killedBy: "warrior-drone",
      diedAt: 83_900,
    };
    lost([killed, soldier("b", "Healthy", false), soldier("c", "Healthy", true)], true);
    const cards = Array.from(document.querySelectorAll(".soldier-widget-debrief"));
    const text = cards.map((card) => [
      card.querySelector(".soldier-status-badge")!.textContent,
      card.querySelector(".debrief-loss-note:not(.debrief-death)")?.textContent ?? null,
    ]);
    expect(text).toEqual([
      ["Restored", "Asset lost: killed in this operation. Restored, nothing is written off."],
      ["Restored", "Asset lost: not extracted. Restored, nothing is written off."],
      [t(I18nKeys.units.status.functional), null],
    ]);
    expect(cards[0].querySelector(".debrief-death")?.textContent).toBe(
      "Killed by Warrior Drone at 01:23",
    );
    expect(cards[0].classList.contains("dead")).toBe(false);
  });

  it("describes a restored soldier marked dead without a recorded killer as left behind", () => {
    lost([soldier("a", "Dead", false)], true);

    const card = document.querySelector(".soldier-widget-debrief");
    expect(card?.querySelector(".debrief-loss-note:not(.debrief-death)")?.textContent).toBe(
      "Asset lost: not extracted. Restored, nothing is written off.",
    );
    expect(card?.querySelector(".debrief-death")).toBeNull();
    expect(card?.textContent).not.toMatch(/killed/i);
  });

  it("is no total loss where the simulation restores a squad that did not get out", () => {
    const [header, sub] = lost([soldier("a", "Healthy", false)]);
    expect(header).toBe("MISSION FAILED");
    expect(sub).toBe("Assets extracted before closure: 0.");
  });

  it("has wording of its own in every language", () => {
    for (const locale of ["en-corporate", "en-standard", "pl", "pl-corporate"]) {
      setLocale(locale);
      const sub = t(I18nKeys.screen.debrief.subheader_partial, { count: 3 });
      expect(sub).toContain("3");
      expect(sub === "Assets extracted before closure: 3.").toBe(locale === "en-corporate");
      expect(t(I18nKeys.screen.debrief.header_partial)).toBe(locale.startsWith("en") ? "MISSION FAILED" : "MISJA NIEUDANA");
    }
  });

  it("heads the in-mission summary the same way", () => {
    const panel = new GameOverPanel({ onAbortMission: vi.fn(), objectivesPanel: new ObjectivesPanel() });
    const box = document.createElement("div");
    const units = [createMockUnit({ state: UnitState.Extracted }), createMockUnit({ state: UnitState.Dead })];

    panel.update(box, createMockGameState({ status: "Lost", units }));

    expect(box.querySelector(".game-over-title")?.textContent).toBe("MISSION FAILED");
  });
});
