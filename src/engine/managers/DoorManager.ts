import type { GameState, Door} from "@src/shared/types";
import { UnitState, BoundaryType } from "@src/shared/types";
import type { GameGrid } from "@src/engine/GameGrid";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { wantsToBreach } from "@src/engine/ai/breaching";

export class DoorManager {
  private doors: Map<string, Door>;
  public doorsVersion = 0;

  constructor(
    mapDoors: Door[] = [],
    private gameGrid: GameGrid,
  ) {
    this.doors = new Map(mapDoors.map((door) => [door.id, door]));
    this.doors.forEach((door) => this.updateDoorBoundary(door));
  }

  public getDoors(): Map<string, Door> {
    return this.doors;
  }

  public setDoors(mapDoors: Door[]): void {
    this.doors.clear();
    for (const door of mapDoors) {
      this.doors.set(door.id, door);
    }
    this.doors.forEach((door) => this.updateDoorBoundary(door));
  }

  public update(state: GameState, dt: number) {
    for (const [id, door] of this.doors.entries()) {
      if (door.state === "Destroyed") continue;

      let newDoor = door;

      if (door.openTimer !== undefined && door.openTimer > 0) {
        const nextTimer = door.openTimer - dt;
        if (nextTimer <= 0) {
          newDoor = {
            ...door,
            state: door.targetState ?? door.state,
            openTimer: undefined,
            targetState: undefined,
          };
          this.updateDoorBoundary(newDoor);
        } else {
          newDoor = {
            ...door,
            openTimer: nextTimer,
          };
        }
        this.doors.set(id, newDoor);
        continue;
      }

      const unitAdjacent = this.isUnitAdjacentToDoor(door, state);
      const soldierAdjacent = this.isSoldierAdjacentToDoor(door, state);

      if (unitAdjacent) {
        if (
          door.state === "Closed" ||
          (door.state === "Locked" && soldierAdjacent)
        ) {
          this.startTransition(id, door, "Open");
        }
      } else if (door.state === "Open") {
        this.startTransition(id, door, "Closed");
      }
    }
  }

  private startTransition(id: string, door: Door, target: "Open" | "Closed") {
    // A door without an open duration changes at once: a zero timer would
    // never count down (voidlock-e9ucu).
    const newDoor: Door =
      door.openDuration > 0
        ? { ...door, targetState: target, openTimer: door.openDuration * 1000 }
        : { ...door, state: target, targetState: undefined, openTimer: undefined };
    this.updateDoorBoundary(newDoor);
    this.doors.set(id, newDoor);
  }

  /** Broken for the rest of the mission: an opening nothing can shut. */
  public destroy(id: string) {
    const door = this.doors.get(id);
    if (!door) return;
    const wreck: Door = {
      ...door,
      state: "Destroyed",
      hp: 0,
      openTimer: undefined,
      targetState: undefined,
    };
    this.updateDoorBoundary(wreck);
    this.doors.set(id, wreck);
  }

  public updateDoorBoundary(door: Door) {
    this.doorsVersion++;
    const graph = this.gameGrid.getGraph();
    if (door.segment.length === 2) {
      const c1 = door.segment[0];
      const c2 = door.segment[1];
      const boundary = graph.getBoundary(c1.x, c1.y, c2.x, c2.y);
      if (boundary) {
        const isPassable =
          door.state === "Open" ||
          door.state === "Destroyed" ||
          door.targetState === "Open";

        // We still mutate boundary.type here because Graph is a complex internal structure
        // that isn't easily made immutable without a large refactor.
        // But for structural sharing of GameState, we've improved Door objects.
        boundary.type = isPassable ? BoundaryType.Open : BoundaryType.Door;
      }
    }
  }

  private isUnitAdjacentToDoor(door: Door, state: GameState): boolean {
    const adjacentCells = door.segment;
    for (const adjCell of adjacentCells) {
      if (
        state.units.some(
          (unit) =>
            unit.state !== UnitState.Dead &&
            unit.state !== UnitState.Extracted &&
            MathUtils.sameCellPosition(unit.pos, adjCell),
        )
      ) {
        return true;
      }
      if (
        state.enemies.some(
          (enemy) =>
            enemy.hp > 0 &&
            // A Lurker lying in wait does not give itself away
            enemy.ambush?.phase !== "Waiting" &&
            // A Breacher with a door to break does not open it
            !wantsToBreach(enemy, state.t) &&
            MathUtils.sameCellPosition(enemy.pos, adjCell),
        )
      ) {
        return true;
      }
    }
    return false;
  }

  private isSoldierAdjacentToDoor(door: Door, state: GameState): boolean {
    const adjacentCells = door.segment;
    for (const adjCell of adjacentCells) {
      if (
        state.units.some(
          (unit) =>
            unit.state !== UnitState.Dead &&
            unit.state !== UnitState.Extracted &&
            MathUtils.sameCellPosition(unit.pos, adjCell),
        )
      ) {
        return true;
      }
    }
    return false;
  }
}
