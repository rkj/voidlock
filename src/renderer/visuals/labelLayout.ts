/**
 * Places the names under the numbered target markers so that no name covers a
 * marker or another name. Cells are small on a phone, and neighbouring names
 * are wider than a cell.
 */

export interface Marker {
  /** Centre of the numbered disc. */
  x: number;
  y: number;
  /** Width of the name in canvas pixels; absent when the marker has none. */
  labelWidth?: number;
  /** The name only restates the number, as "Room 4" does on disc 4. */
  repeatsKey?: boolean;
}

export interface Point {
  x: number;
  y: number;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const MARKER_RADIUS = 24;
/** Below this a disc's number cannot be read. */
const MIN_MARKER_RADIUS = 12;
/** How far a disc may leave its cell's centre and still be clicked as that cell. */
const MAX_SHIFT = 0.45;
export const LABEL_HEIGHT = 18;
const GAP = 3;
/** Distance from a disc's edge to the centre of the name below it. */
const BELOW = 21;

function around(x: number, y: number, width: number, height: number): Box {
  return {
    left: x - width / 2,
    right: x + width / 2,
    top: y - height / 2,
    bottom: y + height / 2,
  };
}

const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** A disc is 24px in a large cell and shrinks with a small one. */
export function markerRadius(cellSize: number): number {
  return Math.max(MIN_MARKER_RADIUS, Math.min(MARKER_RADIUS, cellSize / 5));
}

/** How far a disc's edge clears the nearest of the circles; negative covers one. */
function clearance(
  at: Point,
  radius: number,
  circles: readonly (Point & { radius: number })[],
): number {
  return Math.min(
    Infinity,
    ...circles.map(
      (c) => Math.hypot(at.x - c.x, at.y - c.y) - radius - c.radius,
    ),
  );
}

/**
 * Returns where to draw each disc: on its cell's centre, or moved inside the
 * cell so that it does not cover a soldier or another disc. A crowded cell gets
 * the place that covers least.
 */
export function placeDiscs(
  centres: readonly Point[],
  soldiers: readonly (Point & { radius: number })[],
  cellSize: number,
): Point[] {
  const radius = markerRadius(cellSize);
  const taken = [...soldiers];
  const reach = cellSize * MAX_SHIFT;
  const diagonal = Math.SQRT1_2;
  const directions = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
    [-diagonal, -diagonal],
    [diagonal, -diagonal],
    [-diagonal, diagonal],
    [diagonal, diagonal],
  ];

  return centres.map((centre) => {
    const candidates = [centre];
    for (const step of [0.5, 0.75, 1]) {
      for (const [dx, dy] of directions) {
        candidates.push({
          x: centre.x + dx * reach * step,
          y: centre.y + dy * reach * step,
        });
      }
    }
    let best = centre;
    for (const candidate of candidates) {
      if (clearance(candidate, radius, taken) >= 0) {
        best = candidate;
        break;
      }
      if (clearance(candidate, radius, taken) > clearance(best, radius, taken)) {
        best = candidate;
      }
    }
    taken.push({ ...best, radius });
    return best;
  });
}

/**
 * Returns the centre of each marker's name, or null where there is no free
 * place for it; the side panel lists every name beside its number. Names that
 * say more than the number does, such as "Extraction", are placed first.
 */
export function placeLabels(
  markers: readonly Marker[],
  canvasWidth: number,
  canvasHeight: number,
  clear: {
    radius: number;
    soldiers: readonly (Point & { radius: number })[];
  } = { radius: MARKER_RADIUS, soldiers: [] },
): (Point | null)[] {
  const { radius, soldiers } = clear;
  const taken = [
    ...markers.map((m) => around(m.x, m.y, radius * 2, radius * 2)),
    ...soldiers.map((s) => around(s.x, s.y, s.radius * 2, s.radius * 2)),
  ];

  const places: (Point | null)[] = markers.map(() => null);
  const order = markers
    .map((_, i) => i)
    .sort((a, b) => +!!markers[a].repeatsKey - +!!markers[b].repeatsKey);

  for (const i of order) {
    const m = markers[i];
    const width = m.labelWidth;
    if (width === undefined) continue;
    const half = width / 2;
    const beside = radius + GAP + half;
    const above = radius + GAP + LABEL_HEIGHT / 2;
    const candidates: Point[] = [
      { x: m.x, y: m.y + radius + BELOW },
      { x: m.x, y: m.y - above },
      { x: m.x + beside, y: m.y },
      { x: m.x - beside, y: m.y },
    ];

    for (const candidate of candidates) {
      // A name centred near an edge slides inwards rather than being cut off.
      const x = Math.max(half, Math.min(canvasWidth - half, candidate.x));
      const box = around(x, candidate.y, width, LABEL_HEIGHT);
      if (box.top < 0 || box.bottom > canvasHeight) continue;
      if (taken.some((other) => overlaps(box, other))) continue;
      taken.push(box);
      places[i] = { x, y: candidate.y };
      break;
    }
  }
  return places;
}
