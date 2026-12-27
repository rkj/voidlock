import { MapGeneratorType } from "@src/shared/types";

/**
 * The smallest map side each generator builds for every seed: DenseShip needs
 * five cells for its spine, and some 5x5 TreeShips put the enemy spawn in the
 * extraction room (voidlock-tiny-maps-jg9gr). Static maps bring their own size.
 */
const MINIMUM_MAP_SIZE: Record<MapGeneratorType, number> = {
  [MapGeneratorType.Procedural]: 5,
  [MapGeneratorType.DenseShip]: 5,
  [MapGeneratorType.TreeShip]: 6,
  [MapGeneratorType.Static]: 0,
};

export function minimumMapSize(generator: MapGeneratorType): number {
  return MINIMUM_MAP_SIZE[generator] ?? 0;
}
