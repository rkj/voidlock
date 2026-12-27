/**
 * The two automated players of the balance runners (voidlock balance harness).
 *
 * A player sees the state the client receives (`CoreEngine.getState(true)`,
 * fog of war applied) and answers with at most one command. It never pauses.
 * See docs/spec/balance.md.
 */
import { GameGrid } from "@src/engine/GameGrid";
import { LineOfSight } from "@src/engine/LineOfSight";
import { AI } from "@src/engine/config/GameConstants";
import {
  BoundaryType,
  CommandType,
  EnemyType,
  UnitState,
} from "@src/shared/types";
import type {
  Command,
  Door,
  Enemy,
  GameState,
  MapDefinition,
  Unit,
  Vector2,
} from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";
import { asItemId, asLootId } from "@src/shared/types/ids";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { isCellDiscovered, isCellVisible } from "@src/shared/VisibilityUtils";

/** How often a player may give one command. */
export const DECISION_MS = 500;

export type PlayerName = "autonomous" | "tactical";

export interface AutomatedPlayer {
  decide(state: GameState): Command | null;
}

/** Starts the mission (the runner does that) and gives no further orders. */
export class AutonomousPlayer implements AutomatedPlayer {
  public decide(): Command | null {
    return null;
  }
}

const MEDKIT_HP_SHARE = 0.45;
const REGROUP_DISTANCE = 4;
const OVERWATCH_MS = 4000;
const OVERWATCH_GATHER = 3;
const REGROUP_LABEL = "Regrouping";

/** A room with exactly one way in, and that way a door. */
export interface SingleDoorRoom {
  roomId: string;
  doorId: string;
  /** The cell on the squad's side of the door. */
  outside: Vector2;
}

export function singleDoorRooms(map: MapDefinition): SingleDoorRoom[] {
  const roomOf = new Map(map.cells.map((c) => [`${c.x},${c.y}`, c.roomId]));
  const openings = new Map<string, { doorId?: string; outside: Vector2 }[]>();
  const add = (inside: Vector2, outside: Vector2, doorId?: string) => {
    const room = roomOf.get(`${inside.x},${inside.y}`);
    if (
      !room?.startsWith("room-") ||
      roomOf.get(`${outside.x},${outside.y}`) === room
    )
      return;
    const list = openings.get(room) ?? [];
    // A wide door is one way in, not two
    if (!doorId || !list.some((o) => o.doorId === doorId)) {
      list.push({ doorId, outside });
    }
    openings.set(room, list);
  };
  for (const b of map.boundaries ?? []) {
    if (b.type === BoundaryType.Wall) continue;
    const a = { x: b.x1, y: b.y1 };
    const z = { x: b.x2, y: b.y2 };
    add(a, z, b.doorId);
    add(z, a, b.doorId);
  }
  const rooms: SingleDoorRoom[] = [];
  for (const [roomId, list] of openings) {
    const [only] = list;
    if (list.length === 1 && only.doorId) {
      rooms.push({ roomId, doorId: only.doorId, outside: only.outside });
    }
  }
  return rooms;
}

const onMission = (u: Unit) =>
  u.hp > 0 && u.state !== UnitState.Dead && u.state !== UnitState.Extracted;
const isSoldier = (u: Unit) => u.archetypeId !== "vip";
const cellOf = (p: Vector2) => MathUtils.toCellCoord(p);
const distance = (a: Vector2, b: Vector2) => MathUtils.getDistance(a, b);

/** Busy with a timed action or an order that must not be overwritten. */
function isFree(u: Unit): boolean {
  const type = u.activeCommand?.type;
  return (
    u.state !== UnitState.Channeling &&
    type !== CommandType.PICKUP &&
    type !== CommandType.ESCORT_UNIT &&
    type !== CommandType.EXTRACT &&
    type !== CommandType.USE_ITEM &&
    type !== CommandType.OVERWATCH_POINT
  );
}

function nearest(units: Unit[], to: Vector2): Unit | undefined {
  return [...units].sort(
    (a, b) => distance(a.pos, to) - distance(b.pos, to),
  )[0];
}

/**
 * A competent but simple player. Rules are tried in order and the first one
 * that has an order to give wins the decision.
 */
export class TacticalPlayer implements AutomatedPlayer {
  private map: MapDefinition | null = null;
  private grid: GameGrid | null = null;
  private rooms: SingleDoorRoom[] = [];
  private watchedRooms = new Set<string>();
  private watch: { unitIds: Unit["id"][]; until: number } | null = null;

  public decide(state: GameState): Command | null {
    // The first observation carries the map layout; later ones omit it.
    if (!this.map && state.map.cells.length > 0) {
      this.map = state.map;
      this.grid = new GameGrid(state.map);
      this.rooms = singleDoorRooms(state.map);
    }
    if (state.status !== "Playing") return null;
    return (
      this.grenade(state) ??
      this.medkit(state) ??
      this.extract(state) ??
      this.objectives(state) ??
      this.engagement(state) ??
      this.regroup(state) ??
      this.overwatch(state) ??
      this.explore(state)
    );
  }

  private visibleEnemies(state: GameState): Enemy[] {
    return state.enemies.filter((e) => {
      const c = cellOf(e.pos);
      return e.hp > 0 && isCellVisible(state, c.x, c.y);
    });
  }

  /** Rule 1: a cluster or a hive, never a cell with a friendly in it. */
  private grenade(state: GameState): Command | null {
    if (!(state.squadInventory["frag_grenade"] > 0)) return null;
    const enemies = this.visibleEnemies(state);
    const friends = state.units.filter(onMission).map((u) => cellOf(u.pos));
    let best: { enemy: Enemy; score: number } | null = null;
    for (const enemy of enemies) {
      const cell = cellOf(enemy.pos);
      if (friends.some((f) => f.x === cell.x && f.y === cell.y)) continue;
      let inCell = 0;
      let near = 0;
      for (const other of enemies) {
        const o = cellOf(other.pos);
        const gap = Math.max(Math.abs(o.x - cell.x), Math.abs(o.y - cell.y));
        if (gap === 0) inCell++;
        if (gap <= 1) near++;
      }
      const hive = enemy.type === EnemyType.Hive;
      if (near < 2 && !hive) continue;
      // The blast covers only the target cell, so that count decides
      const score = (hive ? 1000 : 0) + inCell * 10 + near;
      if (!best || score > best.score) best = { enemy, score };
    }
    if (!best) return null;
    return {
      type: CommandType.USE_ITEM,
      unitIds: [],
      itemId: asItemId("frag_grenade"),
      target: cellCenter(cellOf(best.enemy.pos)),
      targetUnitId: best.enemy.id,
    };
  }

  private sees(state: GameState, from: Vector2, to: Vector2): boolean {
    if (!this.grid) return true;
    const doors = new Map<string, Door>(
      (state.map.doors ?? []).map((d) => [d.id, d]),
    );
    return new LineOfSight(this.grid.getGraph(), doors).hasLineOfSight(
      from,
      to,
    );
  }

  /** Rule 2: patch up whoever is hurt and has no enemy in sight. */
  private medkit(state: GameState): Command | null {
    const soldiers = state.units.filter((u) => onMission(u) && isSoldier(u));
    const ordered = soldiers.filter(
      (u) =>
        u.activeCommand?.type === CommandType.USE_ITEM ||
        u.channeling?.action === "UseItem",
    );
    if ((state.squadInventory["medkit"] ?? 0) <= ordered.length) return null;
    const enemies = this.visibleEnemies(state);
    const hurt = soldiers
      .filter(
        (u) =>
          u.hp <= u.maxHp * MEDKIT_HP_SHARE &&
          !ordered.includes(u) &&
          u.state !== UnitState.Channeling &&
          !enemies.some((e) => this.sees(state, u.pos, e.pos)),
      )
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (!hurt) return null;
    return {
      type: CommandType.USE_ITEM,
      unitIds: [hurt.id],
      itemId: asItemId("medkit"),
    };
  }

  /** Nothing left to do but walk out: objectives done or carried, VIP reached. */
  private objectivesDone(state: GameState): boolean {
    if (state.units.some((u) => onMission(u) && u.awaitingRescue)) return false;
    return state.objectives
      .filter((o) => o.kind !== "Escort")
      .every(
        (o) =>
          o.state === "Completed" ||
          state.units.some(
            (u) => onMission(u) && u.carriedObjectiveId === o.id,
          ),
      );
  }

  /** More artifacts left to carry than soldiers with free hands. */
  private cannotWin(state: GameState): boolean {
    if (state.objectives.some((o) => o.state === "Failed")) return true;
    const toCarry = state.objectives.filter(
      (o) =>
        o.state === "Pending" &&
        o.carryRequired &&
        !state.units.some((u) => onMission(u) && u.carriedObjectiveId === o.id),
    ).length;
    const freeHands = state.units.filter(
      (u) => onMission(u) && isSoldier(u) && !u.carriedObjectiveId,
    ).length;
    return toCarry > freeHands;
  }

  private extractionKnown(state: GameState): boolean {
    const ext = state.map.extraction;
    return !!ext && isCellDiscovered(state, ext.x, ext.y);
  }

  /** Rule 3: leave once the job is done, or once it can no longer be done. */
  private extract(state: GameState): Command | null {
    if (!this.extractionKnown(state)) return null;
    if (!this.objectivesDone(state) && !this.cannotWin(state)) return null;
    const leaving = state.units.filter(
      (u) =>
        onMission(u) &&
        isSoldier(u) &&
        u.activeCommand?.type !== CommandType.EXTRACT &&
        u.activeCommand?.type !== CommandType.ESCORT_UNIT &&
        u.activeCommand?.type !== CommandType.USE_ITEM &&
        u.channeling?.action !== "Extract" &&
        u.channeling?.action !== "Pickup",
    );
    if (leaving.length === 0) return null;
    // Carriers stop to shoot less once told to ignore
    const loud = leaving.filter(
      (u) => u.carriedObjectiveId && u.engagementPolicy !== "IGNORE",
    );
    if (loud.length > 0) {
      return {
        type: CommandType.SET_ENGAGEMENT,
        unitIds: loud.map((u) => u.id),
        mode: "IGNORE",
      };
    }
    return { type: CommandType.EXTRACT, unitIds: leaving.map((u) => u.id) };
  }

  /** Rule 4: pick things up, reach the VIP, walk the VIP out. */
  private objectives(state: GameState): Command | null {
    const soldiers = state.units.filter((u) => onMission(u) && isSoldier(u));
    const free = soldiers.filter(isFree);

    // A dropped artifact is its objective again, at the cell where it fell
    for (const o of state.objectives) {
      if (
        o.kind !== "Recover" ||
        o.state !== "Pending" ||
        !o.visible ||
        !o.targetCell
      )
        continue;
      const taken = state.units.some(
        (u) =>
          onMission(u) &&
          (u.carriedObjectiveId === o.id ||
            u.channeling?.targetId === o.id ||
            (u.activeCommand?.type === CommandType.PICKUP &&
              u.activeCommand.lootId === o.id)),
      );
      if (taken) continue;
      const hands = free.filter(
        (u) => !o.carryRequired || !u.carriedObjectiveId,
      );
      const picker = nearest(hands, cellCenter(o.targetCell));
      if (picker) {
        return {
          type: CommandType.PICKUP,
          unitIds: [picker.id],
          lootId: asLootId(o.id),
        };
      }
    }

    const vip = state.units.find((u) => onMission(u) && !isSoldier(u));
    if (!vip) return null;
    if (vip.awaitingRescue) {
      const goingThere = soldiers.some(
        (u) =>
          u.activeCommand?.type === CommandType.MOVE_TO &&
          MathUtils.sameCellPosition(u.activeCommand.target, vip.pos),
      );
      const rescuer = goingThere ? undefined : nearest(free, vip.pos);
      if (!rescuer) return null;
      return {
        type: CommandType.MOVE_TO,
        unitIds: [rescuer.id],
        target: cellCenter(cellOf(vip.pos)),
      };
    }
    if (!this.extractionKnown(state)) return null;
    const escorted = soldiers.some(
      (u) => u.activeCommand?.type === CommandType.ESCORT_UNIT,
    );
    const escort = escorted ? undefined : nearest(free, vip.pos);
    if (!escort) return null;
    return {
      type: CommandType.ESCORT_UNIT,
      unitIds: [escort.id],
      targetId: vip.id,
    };
  }

  /** Rule 5: shoot back, except while hauling something or someone out. */
  private engagement(state: GameState): Command | null {
    for (const u of state.units) {
      if (!onMission(u) || !isSoldier(u)) continue;
      const type = u.activeCommand?.type;
      const hauling =
        type === CommandType.ESCORT_UNIT ||
        (type === CommandType.EXTRACT && !!u.carriedObjectiveId);
      // Undo only this player's own IGNORE
      const restore =
        !hauling &&
        !u.carriedObjectiveId &&
        type !== CommandType.EXTRACT &&
        u.engagementPolicy === "IGNORE" &&
        u.engagementPolicySource === "Manual";
      if (hauling && u.engagementPolicy !== "IGNORE") {
        return {
          type: CommandType.SET_ENGAGEMENT,
          unitIds: [u.id],
          mode: "IGNORE",
        };
      }
      if (restore) {
        return {
          type: CommandType.SET_ENGAGEMENT,
          unitIds: [u.id],
          mode: "ENGAGE",
        };
      }
    }
    return null;
  }

  /** Rule 6: bring back whoever strayed from the others. */
  private regroup(state: GameState): Command | null {
    const soldiers = state.units.filter((u) => onMission(u) && isSoldier(u));
    if (soldiers.length < 2) return null;
    const centre = {
      x: soldiers.reduce((sum, u) => sum + u.pos.x, 0) / soldiers.length,
      y: soldiers.reduce((sum, u) => sum + u.pos.y, 0) / soldiers.length,
    };
    const anchor = nearest(soldiers, centre);
    if (!anchor) return null;
    const stray = soldiers
      .filter(
        (u) =>
          u !== anchor &&
          isFree(u) &&
          !u.carriedObjectiveId &&
          u.activeCommand?.type !== CommandType.MOVE_TO &&
          distance(u.pos, centre) > REGROUP_DISTANCE,
      )
      .sort((a, b) => distance(b.pos, centre) - distance(a.pos, centre))[0];
    if (!stray) return null;
    return {
      type: CommandType.MOVE_TO,
      unitIds: [stray.id],
      target: cellCenter(cellOf(anchor.pos)),
      label: REGROUP_LABEL,
    };
  }

  /** Rule 7: stand ready at the only door of a room nobody has looked into. */
  private overwatch(state: GameState): Command | null {
    if (this.watch) {
      if (state.t < this.watch.until) return null;
      // Only those still holding: the others have new orders by now
      const unitIds = state.units
        .filter(
          (u) =>
            this.watch?.unitIds.includes(u.id) &&
            u.activeCommand?.type === CommandType.OVERWATCH_POINT,
        )
        .map((u) => u.id);
      this.watch = null;
      return unitIds.length > 0 ? { type: CommandType.EXPLORE, unitIds } : null;
    }
    if (!this.map || this.visibleEnemies(state).length > 0) return null;
    const free = state.units.filter(
      (u) => onMission(u) && isSoldier(u) && isFree(u) && !u.carriedObjectiveId,
    );
    const cells = this.map.cells;
    for (const room of this.rooms) {
      if (this.watchedRooms.has(room.roomId)) continue;
      if (
        cells.some(
          (c) => c.roomId === room.roomId && isCellDiscovered(state, c.x, c.y),
        )
      )
        continue;
      const door = state.map.doors?.find((d) => d.id === room.doorId);
      if (door?.state !== "Closed") continue;
      if (!isCellDiscovered(state, room.outside.x, room.outside.y)) continue;
      const at = cellCenter(room.outside);
      if (!free.some((u) => distance(u.pos, at) <= 1.5)) continue;
      const gathered = free.filter(
        (u) => distance(u.pos, at) <= OVERWATCH_GATHER,
      );
      // A lone scout has no squad to set up
      if (gathered.length < 2) continue;
      this.watchedRooms.add(room.roomId);
      const unitIds = gathered.map((u) => u.id);
      this.watch = { unitIds, until: state.t + OVERWATCH_MS };
      return { type: CommandType.OVERWATCH_POINT, unitIds, target: at };
    }
    return null;
  }

  /** Rule 8: nobody stands about with their AI off. */
  private explore(state: GameState): Command | null {
    const idle = state.units.filter(
      (u) =>
        onMission(u) &&
        isSoldier(u) &&
        u.aiEnabled === false &&
        u.state !== UnitState.Channeling &&
        u.commandQueue.length === 0 &&
        // A finished hold or escort keeps the AI off; a standing watch does not count
        (!u.activeCommand ||
          (u.activeCommand.type === CommandType.OVERWATCH_POINT &&
            !this.watch)) &&
        u.hp > u.maxHp * AI.LOW_HP_THRESHOLD,
    );
    if (idle.length === 0) return null;
    return { type: CommandType.EXPLORE, unitIds: idle.map((u) => u.id) };
  }
}

export function createPlayer(name: PlayerName): AutomatedPlayer {
  return name === "tactical" ? new TacticalPlayer() : new AutonomousPlayer();
}
