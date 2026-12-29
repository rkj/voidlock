// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { UIUtils } from "@src/renderer/utils/UIUtils";
import { DeploymentPanel } from "@src/renderer/ui/panels/HUDPanels";
import { t, I18nKeys } from "@src/renderer/i18n";

/** Arrow keys on a slider also moved the focus away from it (voidlock-oxslr). */
describe("arrow keys on a focused slider", () => {
  beforeEach(() => {
    document.body.innerHTML =
      '<div id="box"><button>a</button><input type="range" /><button>b</button></div>';
  });

  it("are left to the slider", () => {
    const slider = document.querySelector("input")!;
    slider.focus();
    const event = new KeyboardEvent("keydown", { key: "ArrowRight" });

    const taken = UIUtils.handleArrowNavigation(
      event,
      document.getElementById("box")!,
    );

    expect(taken).toBe(false);
    expect(document.activeElement).toBe(slider);
  });
});

/** A phone was told to click and double-click (voidlock-bkc7c). */
describe("deployment text", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="panel"></div>';
  });
  afterEach(() => {
    document.documentElement.classList.remove("mobile-touch");
  });

  it.each([
    [true, I18nKeys.hud.deployment_desc_touch],
    [false, I18nKeys.hud.deployment_desc],
  ])("suits the pointer (touch %s)", (touch, key) => {
    document.documentElement.classList.toggle("mobile-touch", touch);
    const panel = new DeploymentPanel({
      getBinder: () => ({ initialize: vi.fn() }),
      getCurrentState: () => null,
      getSelectedUnitId: () => null,
    } as any);
    const container = document.getElementById("panel")!;

    panel.update(container, { units: [], map: { squadSpawns: [] } } as any);

    expect(container.querySelector(".deployment-desc")!.textContent).toBe(t(key));
  });
});
