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
export const LABEL_HEIGHT = 18;
const GAP = 3;
/** Distance from a marker's centre to the centre of the name below it. */
const BELOW = 45;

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

/**
 * Returns the centre of each marker's name, or null where there is no free
 * place for it; the side panel lists every name beside its number. Names that
 * say more than the number does, such as "Extraction", are placed first.
 */
export function placeLabels(
  markers: readonly Marker[],
  canvasWidth: number,
  canvasHeight: number,
): (Point | null)[] {
  const taken = markers.map((m) =>
    around(m.x, m.y, MARKER_RADIUS * 2, MARKER_RADIUS * 2),
  );

  const places: (Point | null)[] = markers.map(() => null);
  const order = markers
    .map((_, i) => i)
    .sort((a, b) => +!!markers[a].repeatsKey - +!!markers[b].repeatsKey);

  for (const i of order) {
    const m = markers[i];
    const width = m.labelWidth;
    if (width === undefined) continue;
    const half = width / 2;
    const beside = MARKER_RADIUS + GAP + half;
    const above = MARKER_RADIUS + GAP + LABEL_HEIGHT / 2;
    const candidates: Point[] = [
      { x: m.x, y: m.y + BELOW },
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
