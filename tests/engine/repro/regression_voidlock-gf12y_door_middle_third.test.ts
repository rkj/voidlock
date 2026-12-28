/**
 * voidlock-gf12y: an open door's middle third is its opening and the outer
 * thirds are struts (docs/spec/ui/rendering.md). The firing rule also asked for
 * 0.1 cells to spare on each side, so shots whose line crossed the opening near
 * a strut, or at a steep angle, were refused.
 */
import { describe, it, expect } from "vitest";
import { LineOfSight } from "@src/engine/LineOfSight";
import { GameGrid } from "@src/engine/GameGrid";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import type { Door, MapDefinition, Vector2 } from "@src/shared/types";

/** Columns 0-1 and 2-3 are two rooms joined by a door in row 1, at x = 2. */
function twoRooms(state: Door["state"] = "Open"): MapDefinition {
  return makeFloorMap(4, 3, {
    walls: [
      { p1: { x: 2, y: 0 }, p2: { x: 2, y: 1 } },
      { p1: { x: 2, y: 2 }, p2: { x: 2, y: 3 } },
    ],
    doors: [
      {
        id: "door",
        segment: [
          { x: 1, y: 1 },
          { x: 2, y: 1 },
        ],
        orientation: "Vertical",
        state,
        hp: 100,
        maxHp: 100,
        openDuration: 1,
      },
    ],
    spawnPoints: [],
    extraction: { x: 0, y: 2 },
  });
}

/** Line of fire both ways, on the map and on its mirror with the door flat. */
function fires(map: MapDefinition, a: Vector2, b: Vector2): boolean[] {
  const flip = (p: Vector2) => ({ x: p.y, y: p.x });
  const flipped: MapDefinition = {
    ...map,
    width: map.height,
    height: map.width,
    cells: map.cells.map((c) => ({ ...c, ...flip(c) })),
    walls: map.walls?.map((w) => ({ p1: flip(w.p1), p2: flip(w.p2) })),
    doors: map.doors?.map((d) => ({
      ...d,
      orientation: "Horizontal",
      segment: d.segment.map(flip),
    })),
    extraction: flip(map.extraction!),
  };
  return [
    { m: map, p: a, q: b },
    { m: flipped, p: flip(a), q: flip(b) },
  ].flatMap(({ m, p, q }) => {
    const doors = new Map((m.doors ?? []).map((d) => [d.id, d]));
    const los = new LineOfSight(new GameGrid(m).getGraph(), doors);
    return [los.hasLineOfFire(p, q), los.hasLineOfFire(q, p)];
  });
}

const ALL = [true, true, true, true];
const NONE = [false, false, false, false];
const at = (x: number, y: number): Vector2 => ({ x, y });

describe("voidlock-gf12y: a shot through the middle third of an open door", () => {
  it("passes between two units on their cell centres", () => {
    expect(fires(twoRooms(), at(0.5, 1.5), at(3.5, 1.5))).toEqual(ALL);
  });

  // Crosses the boundary at 0.6 of the door's cell edge
  it("passes with one unit off-centre in its cell", () => {
    expect(fires(twoRooms(), at(0.5, 1.7), at(3.5, 1.5))).toEqual(ALL);
  });

  it.each([1.34, 1.4, 1.6, 1.66])(
    "passes straight across at %f, next to a strut",
    (y) => {
      expect(fires(twoRooms(), at(0.5, y), at(3.5, y))).toEqual(ALL);
    },
  );

  it("passes on a steep diagonal through the opening", () => {
    expect(fires(twoRooms(), at(1.5, 0.5), at(2.5, 2.5))).toEqual(ALL);
  });

  it.each([1.1, 1.3, 1.32, 1.68, 1.7, 1.9])(
    "is stopped by a strut crossed at %f",
    (y) => {
      expect(fires(twoRooms(), at(0.5, y), at(3.5, y))).toEqual(NONE);
    },
  );

  it("is stopped by a strut crossed on a diagonal", () => {
    expect(fires(twoRooms(), at(1.5, 0.3), at(2.5, 2.3))).toEqual(NONE);
  });

  it("is stopped by a door that is not open", () => {
    expect(fires(twoRooms("Closed"), at(0.5, 1.5), at(3.5, 1.5))).toEqual(NONE);
  });

  it("passes a destroyed door", () => {
    expect(fires(twoRooms("Destroyed"), at(0.5, 1.4), at(3.5, 1.4))).toEqual(
      ALL,
    );
  });
});
