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
  ItemLibrary,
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
/** A convoy's leader waits when a follower falls this far behind. */
const CONVOY_WAIT_DISTANCE = 3;
const CONVOY_GO_DISTANCE = 2;
const RETREAT_HP_SHARE = 0.4;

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

const lightFirst = <T extends { carryRequired?: boolean }>(list: T[]) =>
  [...list].sort(
    (a, b) => Number(!!a.carryRequired) - Number(!!b.carryRequired),
  );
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
  private retreating = false;
  private leaderId: Unit["id"] | null = null;
  /** The leader has been stopped to let the others catch up. */
  private holding = false;
  private mined = new Set<string>();
  private sentried = new Set<string>();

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
      this.stimpack(state) ??
      this.retreat(state) ??
      this.convoy(state) ??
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

  /** A quick patch for whoever a medkit cannot help right now. */
  private stimpack(state: GameState): Command | null {
    if (!(state.squadInventory["stimpack"] > 0)) return null;
    const hurt = state.units.find(
      (u) =>
        onMission(u) &&
        isSoldier(u) &&
        u.hp <= u.maxHp * MEDKIT_HP_SHARE &&
        u.state !== UnitState.Channeling &&
        u.activeCommand?.type !== CommandType.USE_ITEM &&
        u.activeCommand?.type !== CommandType.PICKUP,
    );
    if (!hurt) return null;
    return {
      type: CommandType.USE_ITEM,
      unitIds: [hurt.id],
      itemId: asItemId("stimpack"),
    };
  }

  /** Too few left, or too hurt to go on: get the survivors out. */
  private shouldRetreat(state: GameState): boolean {
    const squad = state.units.filter(isSoldier);
    const living = squad.filter(onMission);
    if (living.length === 0 || this.objectivesDone(state)) return false;
    const alive = squad.filter((u) => u.state !== UnitState.Dead && u.hp > 0);
    if (alive.length * 2 < squad.length) return true;
    return (
      !(state.squadInventory["medkit"] > 0) &&
      living.every((u) => u.hp < u.maxHp * RETREAT_HP_SHARE)
    );
  }

  private retreat(state: GameState): Command | null {
    // Once called, the retreat is not called off
    this.retreating ||= this.shouldRetreat(state);
    if (!this.retreating || !this.extractionKnown(state)) return null;
    return this.sendOut(state);
  }

  private sendOut(state: GameState): Command | null {
    const leaving = state.units.filter(
      (u) =>
        onMission(u) &&
        isSoldier(u) &&
        u.activeCommand?.type !== CommandType.EXTRACT &&
        u.activeCommand?.type !== CommandType.USE_ITEM &&
        u.channeling?.action !== "Extract",
    );
    if (leaving.length === 0) return null;
    return { type: CommandType.EXTRACT, unitIds: leaving.map((u) => u.id) };
  }

  /** The VIP on the way out: freed, alive and somewhere to go. */
  private walkingVip(state: GameState): Unit | undefined {
    if (!this.extractionKnown(state)) return undefined;
    return state.units.find(
      (u) => onMission(u) && !isSoldier(u) && !u.awaitingRescue,
    );
  }

  /** Orders everyone not yet doing so to stay with `target`. */
  private follow(state: GameState, target: Unit): Command | null {
    const followers = state.units.filter(
      (u) =>
        onMission(u) &&
        isSoldier(u) &&
        u.id !== target.id &&
        u.state !== UnitState.Channeling &&
        u.activeCommand?.type !== CommandType.USE_ITEM &&
        !(
          u.activeCommand?.type === CommandType.ESCORT_UNIT &&
          u.activeCommand.targetId === target.id
        ),
    );
    if (followers.length === 0) return null;
    return {
      type: CommandType.ESCORT_UNIT,
      unitIds: followers.map((u) => u.id),
      targetId: target.id,
    };
  }

  /** Objectives nobody has in hand yet. */
  private onTheFloor(state: GameState) {
    return state.objectives.filter(
      (o) =>
        o.kind !== "Escort" &&
        o.state === "Pending" &&
        !state.units.some((u) => onMission(u) && u.carriedObjectiveId === o.id),
    );
  }

  /**
   * Who leads once something is being carried: while there is more to do, a
   * soldier able to do it; after that, the carrier with the longest way home.
   */
  private leader(state: GameState): Unit | undefined {
    const soldiers = state.units.filter((u) => onMission(u) && isSoldier(u));
    const left = this.cannotWin(state) ? [] : this.onTheFloor(state);
    let able = soldiers;
    if (left.length > 0) {
      if (left.every((o) => o.carryRequired)) {
        able = soldiers.filter((u) => !u.carriedObjectiveId);
      }
    } else {
      able = soldiers.filter((u) => u.carriedObjectiveId);
    }
    const current = able.find((u) => u.id === this.leaderId);
    if (current) return current;
    const target = left.find((o) => o.visible && o.targetCell)?.targetCell;
    if (target) return nearest(able, cellCenter(target));
    const ext = state.map.extraction;
    if (left.length > 0 || !ext) return able[0];
    const home = cellCenter(ext);
    return [...able].sort(
      (a, b) => distance(b.pos, home) - distance(a.pos, home),
    )[0];
  }

  /** What the leader of the convoy does next. */
  private lead(state: GameState, leader: Unit): Command | null {
    const unitIds = [leader.id];
    const type = leader.activeCommand?.type;
    if (leader.state === UnitState.Channeling || type === CommandType.USE_ITEM)
      return null;
    const others = state.units.filter(
      (u) => onMission(u) && isSoldier(u) && u.id !== leader.id,
    );
    const limit = this.holding ? CONVOY_GO_DISTANCE : CONVOY_WAIT_DISTANCE;
    const straggling = others.some((u) => distance(u.pos, leader.pos) > limit);
    if (straggling) {
      if (this.holding) return null;
      this.holding = true;
      return { type: CommandType.STOP, unitIds };
    }
    this.holding = false;

    const left = this.cannotWin(state) ? [] : this.onTheFloor(state);
    if (left.length === 0) {
      if (!this.extractionKnown(state)) return this.scout(leader);
      return type === CommandType.EXTRACT
        ? null
        : { type: CommandType.EXTRACT, unitIds };
    }
    // Carrying slows, so what can be done empty-handed comes first
    const seen = lightFirst(left).find(
      (o) =>
        o.kind === "Recover" &&
        o.visible &&
        !(o.carryRequired && leader.carriedObjectiveId),
    );
    if (seen) {
      return type === CommandType.PICKUP
        ? null
        : {
            type: CommandType.PICKUP,
            unitIds,
            lootId: asLootId(seen.id),
          };
    }
    return this.scout(leader);
  }

  /** Explore, without repeating an order that is already being carried out. */
  private scout(leader: Unit): Command | null {
    const type = leader.activeCommand?.type;
    if (type === CommandType.EXPLORE) return null;
    return leader.aiEnabled === false || type
      ? { type: CommandType.EXPLORE, unitIds: [leader.id] }
      : null;
  }

  private convoying(state: GameState): boolean {
    return (
      !!this.walkingVip(state) ||
      state.units.some((u) => onMission(u) && !!u.carriedObjectiveId)
    );
  }

  /** Nobody goes home alone: a VIP or a carrier is walked out by all. */
  private convoy(state: GameState): Command | null {
    if (this.retreating) return null;
    const vip = this.walkingVip(state);
    if (vip) return this.follow(state, vip);
    if (!this.convoying(state)) return null;
    const leader = this.leader(state);
    if (!leader) return null;
    if (leader.id !== this.leaderId) {
      this.leaderId = leader.id;
      this.holding = false;
    }
    return this.follow(state, leader) ?? this.lead(state, leader);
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
    if (this.retreating || this.convoying(state)) return null;
    if (!this.extractionKnown(state)) return null;
    if (!this.objectivesDone(state) && !this.cannotWin(state)) return null;
    // A VIP still to be freed is not left behind while the job can be done
    return this.sendOut(state);
  }

  /** Rule 4: pick things up, reach the VIP, walk the VIP out. */
  private objectives(state: GameState): Command | null {
    if (this.retreating || this.convoying(state)) return null;
    const soldiers = state.units.filter((u) => onMission(u) && isSoldier(u));
    const free = soldiers.filter(isFree);

    // A dropped artifact is its objective again, at the cell where it fell
    for (const o of lightFirst(state.objectives)) {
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
    return null;
  }

  /** Rule 5: shoot back, except while hauling something or someone out. */
  private engagement(state: GameState): Command | null {
    for (const u of state.units) {
      if (!onMission(u) || !isSoldier(u)) continue;
      const type = u.activeCommand?.type;
      const hauling = type === CommandType.EXTRACT && !!u.carriedObjectiveId;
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
    if (this.retreating || this.convoying(state)) return null;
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
    if (this.retreating || this.convoying(state)) return null;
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
      const back = this.stepBack(state, room);
      const place = this.deploy(state, room, gathered, back);
      if (place) return place;
      this.watchedRooms.add(room.roomId);
      const unitIds = gathered.map((u) => u.id);
      this.watch = { unitIds, until: state.t + OVERWATCH_MS };
      // Nobody waits on top of their own mine
      const target = this.mined.has(room.roomId) && back ? back : room.outside;
      return {
        type: CommandType.OVERWATCH_POINT,
        unitIds,
        target: cellCenter(target),
      };
    }
    return null;
  }

  /** A cell one step further from the door than the one in front of it. */
  private stepBack(state: GameState, room: SingleDoorRoom): Vector2 | null {
    const { x, y } = room.outside;
    const steps = [
      { x: x + 1, y },
      { x: x - 1, y },
      { x, y: y + 1 },
      { x, y: y - 1 },
    ];
    return (
      steps.find((to) => {
        const boundary = this.grid?.getGraph().getBoundary(x, y, to.x, to.y);
        return (
          !boundary?.doorId &&
          isCellDiscovered(state, to.x, to.y) &&
          this.grid?.canMove({ fromX: x, fromY: y, toX: to.x, toY: to.y })
        );
      }) ?? null
    );
  }

  /** A mine in front of the door and a sentry behind it, once per room. */
  private deploy(
    state: GameState,
    room: SingleDoorRoom,
    gathered: Unit[],
    back: Vector2 | null,
  ): Command | null {
    const hands = gathered[0];
    const use = (itemId: string, cell: Vector2): Command => ({
      type: CommandType.USE_ITEM,
      unitIds: [hands.id],
      itemId: asItemId(itemId),
      target: cellCenter(cell),
    });
    if (
      back &&
      !this.mined.has(room.roomId) &&
      state.squadInventory["mine"] > 0
    ) {
      this.mined.add(room.roomId);
      return use("mine", room.outside);
    }
    const sentry = Object.keys(state.squadInventory).find(
      (id) =>
        ItemLibrary[id]?.action === "Sentry" && state.squadInventory[id] > 0,
    );
    if (sentry && !this.sentried.has(room.roomId)) {
      this.sentried.add(room.roomId);
      return use(sentry, back ?? room.outside);
    }
    return null;
  }

  /** Rule 8: nobody stands about with their AI off. */
  private explore(state: GameState): Command | null {
    const idle = state.units.filter(
      (u) =>
        onMission(u) &&
        isSoldier(u) &&
        !(this.holding && u.id === this.leaderId) &&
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
