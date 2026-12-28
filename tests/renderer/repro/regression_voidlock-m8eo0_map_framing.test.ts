// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { MapCamera } from "@src/renderer/app/MapCamera";
import { markCellDiscovered } from "@src/shared/VisibilityUtils";
import { UnitState } from "@src/shared/types";

/** A 6x6 map whose known rooms are the bottom two rows. */
function mission() {
  const state: any = {
    map: { width: 6, height: 6 },
    units: [{ pos: { x: 1.5, y: 5.5 }, state: UnitState.Idle }],
  };
  for (let x = 0; x < 3; x++) {
    markCellDiscovered(state, x, 4);
    markCellDiscovered(state, x, 5);
  }
  return state;
}

function view(width: number, height: number) {
  const container = document.createElement("div");
  const size = { width, height };
  Object.defineProperty(container, "clientWidth", { get: () => size.width });
  Object.defineProperty(container, "clientHeight", { get: () => size.height });
  const canvas = document.createElement("canvas");
  const renderer = {
    cellSize: 128,
    setCellSize(cell: number) {
      this.cellSize = cell;
    },
    render: vi.fn(),
  };
  return {
    container,
    canvas,
    renderer,
    size,
    camera: new MapCamera(container, canvas, renderer),
  };
}

describe("MapCamera (voidlock-m8eo0)", () => {
  it("centres the known rooms and refits when the view shrinks", () => {
    const { container, canvas, renderer, size, camera } = view(960, 720);
    const state = mission();

    camera.frame(state);
    expect(renderer.cellSize).toBe(120);
    expect(canvas.style.margin).toBe("360px 480px");
    expect([container.scrollLeft, container.scrollTop]).toEqual([180, 600]);

    // The soldier cards appear and take height from the map.
    size.height = 540;
    camera.frame(state);
    expect(renderer.cellSize).toBe(90);
    expect([container.scrollLeft, container.scrollTop]).toEqual([135, 450]);
  });

  it("follows the squad across a map wider than the view", () => {
    const { container, camera } = view(64, 720);
    const state = mission();
    camera.frame(state);
    const before = container.scrollLeft;

    // No new room is found, the squad walks to the other end of the known ones.
    state.units[0].pos.x = 2.5;
    camera.frame(state);
    expect(container.scrollLeft).toBeGreaterThan(before);
  });

  it("follows the squad again when the mission starts", () => {
    const { container, camera } = view(960, 720);
    const state = mission();
    state.status = "Deployment";
    camera.frame(state);
    const framed = container.scrollLeft;

    // Selecting a soldier's card moves the view.
    container.scrollLeft += 100;
    camera.frame(state);
    state.status = "Playing";
    camera.frame(state);
    expect(container.scrollLeft).toBe(framed);
  });

  it("leaves the view alone once the player has panned", () => {
    const { container, renderer, size, camera } = view(960, 720);
    const state = mission();
    camera.frame(state);

    container.scrollLeft += 100;
    size.height = 540;
    camera.frame(state);
    expect(renderer.cellSize).toBe(120);
    expect(container.scrollLeft).toBe(280);
  });
});
