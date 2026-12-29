import { describe, it, expect } from "vitest";
import {
  markerRadius,
  placeDiscs,
  MARKER_RADIUS,
} from "@src/renderer/visuals/labelLayout";

/** Move To Room drew its numbers over the soldiers (voidlock-10l6l). */
describe("room numbers on the map", () => {
  const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);

  it.each([52, 128])(
    "leave a soldier in the same %ipx cell uncovered and stay in the cell",
    (cell) => {
      const centre = { x: cell * 2.5, y: cell * 2.5 };
      // Where a soldier stands: on the centre, or jittered off it.
      for (const [dx, dy] of [
        [0, 0],
        [0.15, 0.1],
        [-0.2, -0.2],
      ]) {
        const soldier = {
          x: centre.x + dx * cell,
          y: centre.y + dy * cell,
          radius: cell / 6,
        };
        const [disc] = placeDiscs([centre], [soldier], cell);

        expect(distance(disc, soldier)).toBeGreaterThanOrEqual(
          markerRadius(cell) + soldier.radius,
        );
        // A click on the disc still selects the room's cell.
        expect(Math.abs(disc.x - centre.x)).toBeLessThan(cell / 2);
        expect(Math.abs(disc.y - centre.y)).toBeLessThan(cell / 2);
      }
    },
  );

  it("sit on the cell's centre when nobody is there", () => {
    expect(placeDiscs([{ x: 64, y: 64 }], [], 128)).toEqual([{ x: 64, y: 64 }]);
  });

  it("shrink with a small cell", () => {
    expect(markerRadius(128)).toBe(MARKER_RADIUS);
    expect(markerRadius(52)).toBeLessThan(13);
    expect(markerRadius(20)).toBe(12);
  });
});
