// @vitest-environment jsdom
/**
 * After a tap on the map, scrolling the phone's panel panned the map off
 * screen: the deployment map went blank and the squad was lost from view
 * (voidlock-dv7nt).
 */
import { describe, it, expect, vi } from "vitest";
import { TouchGestureRecognizer } from "@src/renderer/controllers/TouchGestureRecognizer";
import type { InputManagerConfig } from "@src/renderer/InputManager";
import type { DeploymentDragController } from "@src/renderer/controllers/DeploymentDragController";

const touch = (target: Element, y: number, lifted = false) =>
  ({
    target,
    touches: lifted ? [] : [{ clientX: 100, clientY: y }],
    changedTouches: [{ clientX: 100, clientY: y }],
  }) as unknown as TouchEvent;

describe("voidlock-dv7nt: a swipe on a panel", () => {
  it("does not pan the map after a tap on it", () => {
    document.body.innerHTML = `<div id="game-container"><canvas id="game-canvas"></canvas></div><div id="panel"></div>`;
    const canvas = document.getElementById("game-canvas")!;
    const panel = document.getElementById("panel")!;
    const config = {
      isDebriefing: () => false,
      currentGameState: () => null,
      handleCanvasClick: vi.fn(),
      panMapBy: vi.fn(),
    };
    const gestures = new TouchGestureRecognizer(
      config as unknown as InputManagerConfig,
      { draggingId: null } as DeploymentDragController,
    );

    gestures.handleTouchStart(touch(canvas, 200));
    gestures.handleTouchEnd(touch(canvas, 200, true));
    expect(config.handleCanvasClick).toHaveBeenCalledTimes(1);

    gestures.handleTouchStart(touch(panel, 700));
    gestures.handleTouchMove(touch(panel, 400));
    gestures.handleTouchEnd(touch(panel, 400, true));

    expect(config.panMapBy).not.toHaveBeenCalled();
    expect(config.handleCanvasClick).toHaveBeenCalledTimes(1);
  });
});
