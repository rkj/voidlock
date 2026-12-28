import { describe, it, expect } from "vitest";
import {
  LABEL_HEIGHT,
  MARKER_RADIUS,
  placeLabels,
  type Marker,
  type Point,
} from "@src/renderer/visuals/labelLayout";

const CELL = 64; // a map cell on a phone

function boxes(markers: Marker[], places: (Point | null)[]) {
  const discs = markers.map((m) => [
    m.x - MARKER_RADIUS,
    m.y - MARKER_RADIUS,
    m.x + MARKER_RADIUS,
    m.y + MARKER_RADIUS,
  ]);
  const names = places.flatMap((p, i) =>
    p
      ? [
          [
            p.x - markers[i].labelWidth! / 2,
            p.y - LABEL_HEIGHT / 2,
            p.x + markers[i].labelWidth! / 2,
            p.y + LABEL_HEIGHT / 2,
          ],
        ]
      : [],
  );
  return { discs, names };
}

const hit = (a: number[], b: number[]) =>
  a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

describe("target names on the map (voidlock-lr3ue)", () => {
  it("never cover a marker or each other, and stay on the map", () => {
    // Room markers side by side and above one another, one in the corner.
    const at = (x: number, y: number, labelWidth: number): Marker => ({
      x: (x + 0.5) * CELL,
      y: (y + 0.5) * CELL,
      labelWidth,
    });
    const markers = [
      at(0, 0, 92),
      at(1, 0, 66),
      at(1, 1, 66),
      at(2, 1, 66),
    ];
    const places = placeLabels(markers, 8 * CELL, 8 * CELL);
    const { discs, names } = boxes(markers, places);

    expect(places.filter(Boolean).length).toBeGreaterThan(1);
    names.forEach((name, i) => {
      expect(name[0]).toBeGreaterThanOrEqual(0);
      expect(name[1]).toBeGreaterThanOrEqual(0);
      discs.forEach((disc) => expect(hit(name, disc)).toBe(false));
      names.slice(i + 1).forEach((other) => expect(hit(name, other)).toBe(false));
    });
  });

  it("give the free place to the name that says more than its number", () => {
    // Extraction and room 4 are targets in the same corner cell, with a
    // marker beside them: only one name fits.
    const corner = { x: CELL / 2, y: CELL / 2 };
    const places = placeLabels(
      [
        { ...corner, labelWidth: 145, repeatsKey: true },
        { ...corner, labelWidth: 92 },
        { x: CELL * 1.5, y: CELL / 2 },
      ],
      8 * CELL,
      8 * CELL,
    );
    expect(places[1]).toEqual({ x: 46, y: CELL / 2 + 45 });
    expect(places[0]).toBeNull();
  });

  it("go below the marker when there is room", () => {
    const [place] = placeLabels(
      [{ x: 320, y: 100, labelWidth: 70 }],
      640,
      640,
    );
    expect(place).toEqual({ x: 320, y: 145 });
  });
});
