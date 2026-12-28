// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { HUDManager } from "@src/renderer/ui/HUDManager";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

describe("voidlock-wpnpb: Pause on a mission that forbids it", () => {
  const label = (allowTacticalPause: boolean, isPaused: boolean, ironman = false) => {
    document.body.innerHTML =
      '<button id="btn-pause-toggle" data-bind-text="settings" data-bind-transform="pauseText"></button>';
    const hud = new HUDManager({
      menuController: { getRenderableState: () => ({ options: [] }), menuState: "ACTION_SELECT" } as any,
      tutorialManager: null,
      isIronman: () => ironman,
      onUnitClick: () => {}, onAbortMission: () => {}, onMenuInput: () => {}, onCopyWorldState: () => {},
      onForceWin: () => {}, onForceLose: () => {}, onStartMission: () => {}, onDeployUnit: () => {},
    });
    hud.update({ status: "Playing", t: 0, units: [], enemies: [], objectives: [], settings: { allowTacticalPause, isPaused } } as any, null);
    const button = document.getElementById("btn-pause-toggle") as HTMLButtonElement;
    return { text: button.textContent, disabled: button.disabled };
  };

  it("is disabled, says why, and never offers to resume", () => {
    for (const isPaused of [false, true]) {
      expect(label(false, isPaused)).toEqual({ text: t(I18nKeys.hud.pause_disabled), disabled: true });
    }
  });

  it("names Ironman and explains on hover (voidlock-s4pu7)", () => {
    expect(label(false, false, true).text).toBe(t(I18nKeys.hud.pause_disabled_ironman));
    expect(document.getElementById("btn-pause-toggle")!.title).toBe(t(I18nKeys.hud.pause_disabled_ironman_tooltip));
  });

  it("works as before when pausing is allowed", () => {
    expect(label(true, false)).toEqual({ text: t(I18nKeys.hud.pause), disabled: false });
    expect(label(true, true)).toEqual({ text: t(I18nKeys.hud.resume), disabled: false });
  });
});
