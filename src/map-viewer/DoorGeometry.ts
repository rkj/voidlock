import type { Door } from "@src/shared/types";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type DoorState = "Open" | "Closed" | "Locked" | "Destroyed";

export interface DoorVisual {
  state: DoorState;
  /** Open doors: small strut rects at the door frame edges. */
  struts: Rect[];
  /** Closed/Locked/Destroyed doors: the panel rect per segment cell. */
  panels: Rect[];
}

/**
 * Door geometry shared by the canvas and SVG render paths (voidlock-nxn2j:
 * this used to be duplicated in both).
 */
export function computeDoorVisual(door: Door, cellSize: number): DoorVisual {
  const state: DoorState = door.state || "Closed";
  const doorInset = cellSize / 8;
  const doorThickness = cellSize / 8;
  const struts: Rect[] = [];
  const panels: Rect[] = [];

  door.segment.forEach((segCell) => {
    const x = segCell.x * cellSize;
    const y = segCell.y * cellSize;
    const s = cellSize;

    if (state === "Open") {
      if (door.orientation === "Vertical") {
        struts.push({ x: x + s - 4, y, width: 4, height: doorInset });
        struts.push({
          x: x + s - 4,
          y: y + s - doorInset,
          width: 4,
          height: doorInset,
        });
      } else {
        struts.push({ x, y: y + s - 4, width: doorInset, height: 4 });
        struts.push({
          x: x + s - doorInset,
          y: y + s - 4,
          width: doorInset,
          height: 4,
        });
      }
    } else if (door.orientation === "Vertical") {
      panels.push({
        x: x + s - doorThickness / 2,
        y: y + doorInset,
        width: doorThickness,
        height: s - doorInset * 2,
      });
    } else {
      panels.push({
        x: x + doorInset,
        y: y + s - doorThickness / 2,
        width: s - doorInset * 2,
        height: doorThickness,
      });
    }
  });

  return { state, struts, panels };
}

/** CSS variable names for a door panel's fill/stroke by state. */
export function doorColorVars(state: DoorState): {
  fill: string;
  stroke: string;
} {
  switch (state) {
    case "Locked":
      return { fill: "--color-door-locked", stroke: "--color-danger" };
    case "Destroyed":
      return {
        fill: "--color-door-destroyed",
        stroke: "--color-door-destroyed",
      };
    default:
      return { fill: "--color-door-closed", stroke: "--color-door-dim" };
  }
}
