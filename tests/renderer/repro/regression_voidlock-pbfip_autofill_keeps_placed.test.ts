/**
 * @vitest-environment jsdom
 */
/**
 * Auto-Fill moved a soldier the player had placed (voidlock-pbfip), and the
 * drag ghost showed part of an internal id (voidlock-2xfah).
 */
import { describe, it, expect, vi } from "vitest";
import { DeploymentPanel } from "@src/renderer/ui/panels/HUDPanels";
import { DeploymentDragController } from "@src/renderer/controllers/DeploymentDragController";
import { asUnitId } from "@src/shared/types/ids";
import { createMockGameState, createMockUnit } from "@tests/helpers/MockFactory";

const spawns = [{ x: 1, y: 1 }, { x: 2, y: 1 }];
const unit = (id: string, pos: { x: number; y: number }, isDeployed: boolean, tacticalNumber: number) =>
  createMockUnit({ id: asUnitId(id), pos, isDeployed, tacticalNumber });

const stateWith = (units: ReturnType<typeof unit>[]) => {
  const state = createMockGameState({ status: "Deployment", units });
  state.map.squadSpawns = spawns;
  return state;
};

describe("voidlock-pbfip: Auto-Fill", () => {
  it("places only those not placed yet, on a free square", () => {
    document.body.innerHTML = '<div id="panel"></div>';
    const state = stateWith([
      unit("soldier_0", { x: 2.5, y: 1.5 }, true, 1),
      unit("soldier_1", { x: 0, y: 0 }, false, 2),
    ]);
    const onDeployUnit = vi.fn();
    const panel = new DeploymentPanel({
      onDeployUnit,
      onStartMission: vi.fn(),
      onAbortMission: vi.fn(),
      onUnitClick: vi.fn(),
      getCurrentState: () => state,
      getBinder: () => ({ initialize: vi.fn() }) as never,
      getSelectedUnitId: () => null,
    });
    panel.update(document.getElementById("panel")!, state);
    const autoFill = document.getElementById("btn-autofill-deployment") as HTMLButtonElement;
    autoFill.click();

    expect(onDeployUnit).toHaveBeenCalledTimes(1);
    expect(onDeployUnit).toHaveBeenCalledWith("soldier_1", 1.5, 1.5);

    // With both placed it has nothing to do, and hands the focus on.
    state.units[1].isDeployed = true;
    state.units[1].pos = { x: 1.5, y: 1.5 };
    autoFill.focus();
    panel.update(document.getElementById("panel")!, state);
    expect(autoFill.disabled).toBe(true);
    expect(document.activeElement?.id).toBe("btn-start-mission");
  });
});

describe("voidlock-2xfah: the drag ghost", () => {
  it("carries the soldier's number", () => {
    document.body.innerHTML = '<canvas id="game-canvas"></canvas>';
    const state = stateWith([unit("soldier_0", { x: 0, y: 0 }, false, 3)]);
    const drag = new DeploymentDragController({ currentGameState: () => state } as never);
    drag.startDrag("soldier_0", 10, 10);
    expect(document.querySelector(".deployment-drag-ghost")!.textContent).toBe("3");
  });
});
