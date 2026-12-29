import type { LineOfSight } from "@src/engine/LineOfSight";
import type { Pathfinder } from "@src/engine/Pathfinder";
import type { MapDefinition, Vector2 } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";
import { MapUtils } from "@src/shared/utils/MapUtils";

export type OpeningPlacement = <T extends Vector2>(
  cells: T[], offset?: Vector2, fallback?: T[],
) => T[];

/** Restrict opening positions relative to all selectable deployment cells. */
export function openingPlacement(
  map: MapDefinition,
  pathfinder: Pathfinder,
  los: LineOfSight,
  minimumSteps: number,
): OpeningPlacement {
  const spawns = MapUtils.getSquadSpawns(map);
  const deployment = spawns.length ? spawns : [map.extraction ?? { x: 0, y: 0 }];
  const starts = deployment.map(cellCenter);
  const steps = pathfinder.walkingSteps(deployment);
  const distance = ({ x, y }: Vector2) => steps.get(`${x},${y}`) ?? Infinity;

  return (cells, offset, fallback = cells) => {
    const isSafe = (cell: Vector2) => {
      if (distance(cell) <= minimumSteps) return false;
      const center = cellCenter(cell);
      const target = offset ? { x: center.x + offset.x, y: center.y + offset.y } : center;
      return !starts.some((start) => los.hasLineOfSight(start, target));
    };
    const safe = cells.filter(isSafe);
    if (safe.length) return safe;
    if (fallback !== cells) {
      const alternate = fallback.filter(isSafe);
      if (alternate.length) return alternate;
    }
    const farthest = Math.max(...fallback.map(distance));
    return fallback.filter((cell) => distance(cell) === farthest);
  };
}
