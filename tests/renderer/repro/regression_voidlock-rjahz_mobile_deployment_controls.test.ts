/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { HUDManager } from "@src/renderer/ui/HUDManager";
import type { MenuController } from "@src/renderer/MenuController";
import { asUnitId } from "@src/shared/types/ids";
import {
  createMockGameState,
  createMockUnit,
} from "@tests/helpers/MockFactory";

const units = [createMockUnit({ id: asUnitId("s1") })];
const deployment = createMockGameState({ status: "Deployment", units });
const playing = createMockGameState({ status: "Playing", units });

const controls = () =>
  document.querySelectorAll(
    "#btn-autofill-deployment, #btn-start-mission, .deployment-summary",
  ).length;

describe("regression voidlock-rjahz: deployment controls stayed on mobile", () => {
  let hud: HUDManager;

  beforeEach(() => {
    window.innerWidth = 390;
    document.body.innerHTML = `
      <div id="right-panel"></div>
      <div id="mobile-action-panel"></div>
      <div id="soldier-list"></div>
    `;
    const menuController = {
      getRenderableState: () => ({ title: "Actions", options: [], breadcrumbs: [] }),
    };
    hud = new HUDManager({
      menuController: menuController as Partial<MenuController> as MenuController,
      tutorialManager: null,
      onUnitClick: vi.fn(),
      onAbortMission: vi.fn(),
      onMenuInput: vi.fn(),
      onCopyWorldState: vi.fn(),
      onForceWin: vi.fn(),
      onForceLose: vi.fn(),
      onStartMission: vi.fn(),
      onDeployUnit: vi.fn(),
    });
  });

  it("removes them when play begins", () => {
    hud.update(deployment, null);
    expect(controls()).toBeGreaterThan(0);

    hud.update(playing, null);

    expect(controls()).toBe(0);
  });

  it("lists the squad again at the next deployment", () => {
    hud.update(deployment, null);
    hud.update(playing, null);

    hud.update(deployment, null);

    expect(document.querySelectorAll(".deployment-unit-item")).toHaveLength(1);
  });
});
