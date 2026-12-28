import { UnitStyle } from "@src/shared/types";
import { EnemyType } from "@src/shared/types/units";

/**
 * What an enemy looks like on the map, shared by the map itself and the HUD
 * lists so that a player can match one to the other.
 */

type Point = readonly [number, number];

/** Image files that stand for enemies when the map draws sprites. */
export const ENEMY_SPRITE_MAP: Readonly<Record<string, string>> = {
  "xeno-mite": "xeno_swarmer_1",
  "warrior-drone": "xeno_drone_2",
  "praetorian-guard": "xeno_guard_3",
  "spitter-acid": "xeno_spitter",
  hive: "void",
};

function polygon(sides: number, radius: number): Point[] {
  return Array.from({ length: sides }, (_, i): Point => {
    const angle = (i * 2 * Math.PI) / sides;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
}

/**
 * Outlines in multiples of the icon size. Types without one are circles, and
 * the Hive is a square of its own.
 *
 * The newer enemies have to read apart from the others when a cell is only a
 * few pixels wide: claws for the Lurker, a dart for the Marksman, a medic's
 * cross for the Tender, a ram's head for the Breacher and a horseshoe magnet
 * for the Signal Leech.
 */
const ENEMY_OUTLINES: Partial<Record<string, readonly Point[]>> = {
  [EnemyType.XenoMite]: [[0, -1], [1, 1], [-1, 1]],
  [EnemyType.WarriorDrone]: polygon(4, 1.2),
  [EnemyType.SpitterAcid]: polygon(8, 1.1),
  [EnemyType.PraetorianGuard]: polygon(6, 1.5),
  [EnemyType.Lurker]: [
    [1.7, 1.7], [0, 1.1], [-1.7, 1.7], [-1.1, 0],
    [-1.7, -1.7], [0, -1.1], [1.7, -1.7], [1.1, 0],
  ],
  [EnemyType.AcidMarksman]: [
    [0, 1.9], [-1.7, -1.3], [0, -0.7], [1.7, -1.3],
  ],
  [EnemyType.BroodTender]: [
    [-0.55, -1.5], [0.55, -1.5], [0.55, -0.55], [1.5, -0.55],
    [1.5, 0.55], [0.55, 0.55], [0.55, 1.5], [-0.55, 1.5],
    [-0.55, 0.55], [-1.5, 0.55], [-1.5, -0.55], [-0.55, -0.55],
  ],
  [EnemyType.Breacher]: [
    [-1.8, -1.5], [1.8, -1.5], [1.8, 0.4], [0.75, 0.4],
    [0.75, 1.9], [-0.75, 1.9], [-0.75, 0.4], [-1.8, 0.4],
  ],
  [EnemyType.SignalLeech]: [
    [-1.7, -1.8], [-0.6, -1.8], [-0.6, -0.5], [0.6, -0.5], [0.6, -1.8],
    [1.7, -1.8], [1.7, 0.9], [0.9, 1.7], [-0.9, 1.7], [-1.7, 0.9],
  ],
};

export function enemyOutline(type: string): readonly Point[] | undefined {
  return ENEMY_OUTLINES[type];
}

/** The map icon of an enemy type as markup, for use next to its name. */
export function enemyMapIcon(
  type: string,
  options: {
    unitStyle: UnitStyle;
    /** Resolves a sprite or image name; without it the shape is used. */
    getAssetUrl?: (logicalName: string) => string | null;
    hiveImage: string;
  },
): string {
  if (options.unitStyle === UnitStyle.Sprites) {
    const url =
      type === EnemyType.Hive
        ? options.hiveImage
        : ENEMY_SPRITE_MAP[type] &&
          options.getAssetUrl?.(ENEMY_SPRITE_MAP[type]);
    if (url) {
      return `<img class="enemy-icon" data-enemy="${type}" src="${url}" alt="">`;
    }
  }

  const outline = enemyOutline(type);
  let shape: string;
  if (type === EnemyType.Hive) {
    shape = `<rect x="-1.8" y="-1.8" width="3.6" height="3.6" fill="var(--color-hive)"/>`;
  } else if (outline) {
    const points = outline
      .map(([x, y]) => `${+x.toFixed(3)},${+y.toFixed(3)}`)
      .join(" ");
    shape = `<polygon points="${points}"/>`;
  } else {
    shape = `<circle r="1"/>`;
  }
  return `<svg class="enemy-icon" data-enemy="${type}" viewBox="-2.1 -2.1 4.2 4.2" aria-hidden="true">${shape}</svg>`;
}
