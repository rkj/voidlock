/**
 * The tactical player with the tuning plan's Search & Recover and Escort rules
 * (voidlock-zq0v6 plan, rules 1 to 4). The rules it replaces stay in
 * TacticalPlayer, so the two can be run on the same seeds. See
 * docs/spec/balance.md.
 */
import {
  CommandType,
  EnemyType,
  ItemLibrary,
  MissionType,
  UnitState,
} from "@src/shared/types";
import type {
  Command,
  Door,
  Enemy,
  GameState,
  Objective,
  Unit,
  Vector2,
} from "@src/shared/types";
import { GAMEPLAY_CONSTANTS } from "@src/engine/config/GameConstants";
import { cellCenter } from "@src/shared/types/geometry";
import { asItemId, asLootId } from "@src/shared/types/ids";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { isCellDiscovered } from "@src/shared/VisibilityUtils";
import {
  AutonomousPlayer,
  cellOf,
  distance,
  isSoldier,
  onMission,
  TacticalPlayer,
  type AutomatedPlayer,
  type PlayerName,
  type SingleDoorRoom,
} from "./TacticalPlayer";
import type { Tactics } from "./overrides";

/** Visible enemies this close to a pickup are dealt with first. */
const PICKUP_CLEAR_RANGE = 3;
/** The leader of the way home waits for a gun farther than this, in path cells. */
const COVER_PATH = 2;
/** This close to the exit, the cover holds back so as not to stand in it. */
const EXIT_HOLD_PATH = 2;
/** How far ahead of a walking VIP the screen goes, in path cells. */
const SCREEN_AHEAD = 3;
const RESCUERS = 2;
const SIEGE_SHOOTERS = 2;

const key = (c: Vector2) => `${c.x},${c.y}`;

/** Doing something that a new order would throw away. */
const occupied = (u: Unit) =>
  u.state === UnitState.Channeling ||
  u.activeCommand?.type === CommandType.PICKUP ||
  u.activeCommand?.type === CommandType.USE_ITEM ||
  u.activeCommand?.type === CommandType.EXTRACT;

export class PlanPlayer extends TacticalPlayer {
  private fields = new Map<string, Map<string, number>>();
  /** Told to stand: the explore rule leaves them there. */
  private posted = new Set<Unit["id"]>();
  private usedMine = false;
  /** Who searches while the carriers follow. */
  private scoutId: Unit["id"] | null = null;
  /** The hive once it has been seen, and whoever is sent against it. */
  private hive: { id: Enemy["id"]; pos: Vector2 } | null = null;
  private hiveInView = false;
  private besiegers = new Map<Unit["id"], Vector2>();

  public constructor(private readonly tactics: Tactics = {}) {
    super();
  }

  public override decide(state: GameState): Command | null {
    this.fields.clear();
    return super.decide(state);
  }

  /**
   * Remembers the hive and picks the two nearest available shooters, each with
   * the closest discovered cell from which their weapon reaches it.
   */
  private aimAtHive(state: GameState): void {
    const grid = this.grid;
    const seen = this.visibleEnemies(state).find(
      (e) => e.type === EnemyType.Hive,
    );
    this.hiveInView = !!seen;
    if (seen) this.hive = { id: seen.id, pos: seen.pos };
    const killed = state.objectives.some(
      (o) => o.kind === "Kill" && o.state === "Completed",
    );
    const held = [...this.besiegers.keys()];
    this.besiegers.clear();
    const hive = this.hive;
    if (!grid || !hive || killed || this.retreating) return;
    const shooters = this.soldiers(state)
      .filter(
        (u) =>
          !occupied(u) && !this.rescuing(state, u) && !u.carriedObjectiveId,
      )
      .sort(
        (a, b) =>
          Number(held.includes(b.id)) - Number(held.includes(a.id)) ||
          this.path(state, a.pos, hive.pos) - this.path(state, b.pos, hive.pos),
      );
    for (const unit of shooters) {
      if (this.besiegers.size >= SIEGE_SHOOTERS) break;
      const cell = this.firingCell(state, unit, hive.pos);
      if (cell) this.besiegers.set(unit.id, cell);
    }
  }

  private firingCell(
    state: GameState,
    unit: Unit,
    target: Vector2,
  ): Vector2 | null {
    const range = unit.stats.attackRange;
    const hiveCell = cellOf(target);
    let best: { cell: Vector2; steps: number } | null = null;
    for (const cell of this.map?.cells ?? []) {
      const at = cellCenter(cell);
      if (distance(at, target) > range) continue;
      if (MathUtils.sameCellPosition(cell, hiveCell)) continue;
      // Only discovered cells that the squad has a way to are in the field
      const steps = this.field(state, unit.pos).get(key(cell));
      if (steps === undefined || (best && steps >= best.steps)) continue;
      if (!this.sees(state, at, target)) continue;
      best = { cell: { x: cell.x, y: cell.y }, steps };
    }
    return best?.cell ?? null;
  }

  /** Walk each shooter to their firing cell and hold them there. */
  private siege(state: GameState): Command | null {
    for (const unit of this.soldiers(state)) {
      const cell = this.besiegers.get(unit.id);
      if (!cell) continue;
      this.posted.add(unit.id);
      const order = MathUtils.sameCellPosition(unit.pos, cell)
        ? this.stop(unit)
        : this.moveTo(unit, cell);
      if (order) return order;
    }
    return null;
  }

  protected override regroup(state: GameState): Command | null {
    return super.regroup(this.withoutBesiegers(state));
  }

  protected override overwatch(state: GameState): Command | null {
    return super.overwatch(this.withoutBesiegers(state));
  }

  private withoutBesiegers(state: GameState): GameState {
    if (this.besiegers.size === 0) return state;
    return {
      ...state,
      units: state.units.filter((u) => !this.besiegers.has(u.id)),
    };
  }

  /**
   * Explore, but only for a soldier under an order. One whose AI is on is
   * already choosing, and the squad's own covering moves would be cancelled by
   * a new order every half second.
   */
  protected override scout(unit: Unit): Command | null {
    return unit.aiEnabled === false &&
      unit.activeCommand?.type !== CommandType.EXPLORE
      ? { type: CommandType.EXPLORE, unitIds: [unit.id] }
      : null;
  }

  /**
   * Steps to `to` from every discovered cell, breadth first. Cells the squad
   * has not seen are not walked through.
   */
  private field(state: GameState, to: Vector2): Map<string, number> {
    const target = cellOf(to);
    const cached = this.fields.get(key(target));
    if (cached) return cached;
    const doors = new Map<string, Door>(
      (state.map.doors ?? []).map((d) => [d.id, d]),
    );
    const steps = new Map<string, number>([[key(target), 0]]);
    const queue = [target];
    for (let head = 0; head < queue.length; head++) {
      const { x, y } = queue[head];
      const next = (steps.get(key(queue[head])) ?? 0) + 1;
      for (const cell of [
        { x: x + 1, y },
        { x: x - 1, y },
        { x, y: y + 1 },
        { x, y: y - 1 },
      ]) {
        if (steps.has(key(cell)) || !isCellDiscovered(state, cell.x, cell.y))
          continue;
        const open = this.grid?.canMove({
          fromX: x,
          fromY: y,
          toX: cell.x,
          toY: cell.y,
          doors,
          allowClosedDoors: true,
          canUnlock: true,
        });
        if (!open) continue;
        steps.set(key(cell), next);
        queue.push(cell);
      }
    }
    this.fields.set(key(target), steps);
    return steps;
  }

  /** Path cells between two places; the straight way when no path is known. */
  private path(state: GameState, from: Vector2, to: Vector2): number {
    const a = cellOf(from);
    const b = cellOf(to);
    return (
      this.field(state, to).get(key(a)) ??
      Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
    );
  }

  private exit(state: GameState): Vector2 | null {
    const ext = state.map.extraction;
    return ext && this.extractionKnown(state) ? cellCenter(ext) : null;
  }

  private loadedSpeed(u: Unit): number {
    if (u.carriedObjectiveId) return u.stats.speed;
    return Math.max(
      GAMEPLAY_CONSTANTS.ENGINE.MIN_UNIT_SPEED,
      u.stats.speed + (ItemLibrary["artifact_heavy"]?.speedBonus ?? 0),
    );
  }

  /** How long the way home takes, in cells per unit of speed. */
  private homeTime(state: GameState, u: Unit): number {
    const home = this.exit(state);
    return home ? this.path(state, u.pos, home) / u.stats.speed : 0;
  }

  private soldiers(state: GameState): Unit[] {
    return state.units.filter((u) => onMission(u) && isSoldier(u));
  }

  private freedVip(state: GameState): Unit | undefined {
    return state.units.find(
      (u) => onMission(u) && !isSoldier(u) && !u.awaitingRescue,
    );
  }

  /** On the way to a VIP still waiting. */
  private rescuing(state: GameState, u: Unit): boolean {
    const vip = state.units.find(
      (v) => onMission(v) && !isSoldier(v) && v.awaitingRescue,
    );
    return (
      !!vip &&
      u.activeCommand?.type === CommandType.MOVE_TO &&
      MathUtils.sameCellPosition(u.activeCommand.target, vip.pos)
    );
  }

  private carriers(state: GameState): Unit[] {
    return this.soldiers(state).filter((u) => u.carriedObjectiveId);
  }

  /** A job: its own orders stand and nothing else is given. */
  private busy(state: GameState, u: Unit): boolean {
    return (
      occupied(u) || this.rescuing(state, u) || this.besiegers.has(u.id)
    );
  }

  /** Never give up the last artifact, or a VIP, that can still be brought out. */
  protected override shouldRetreat(state: GameState): boolean {
    if (this.freedVip(state)) return false;
    const open = state.objectives.filter((o) => o.state !== "Completed");
    if (open.length === 1 && open[0].carryRequired && !this.cannotWin(state))
      return false;
    return super.shouldRetreat(state);
  }

  /** Rule 2, then rules 1 and 3: the rescuers, then who fetches what. */
  protected override objectives(state: GameState): Command | null {
    if (this.retreating) return null;
    return this.rescue(state) ?? this.fetch(state);
  }

  /** Send the two soldiers who can get to the VIP first. */
  private rescue(state: GameState): Command | null {
    const vip = state.units.find(
      (u) => onMission(u) && !isSoldier(u) && u.awaitingRescue,
    );
    if (!vip) return null;
    const at = cellOf(vip.pos);
    if (!isCellDiscovered(state, at.x, at.y)) return null;
    const soldiers = this.soldiers(state);
    const going = soldiers.filter((u) => this.rescuing(state, u)).length;
    if (going >= RESCUERS) return null;
    const time = (u: Unit) => this.path(state, u.pos, vip.pos) / u.stats.speed;
    const next = soldiers
      .filter((u) => !this.busy(state, u) && !u.carriedObjectiveId)
      .sort((a, b) => time(a) - time(b))[0];
    if (!next) return null;
    return {
      type: CommandType.MOVE_TO,
      unitIds: [next.id],
      target: cellCenter(at),
    };
  }

  private taken(state: GameState, o: Objective): boolean {
    return state.units.some(
      (u) =>
        onMission(u) &&
        (u.carriedObjectiveId === o.id ||
          u.channeling?.targetId === o.id ||
          (u.activeCommand?.type === CommandType.PICKUP &&
            u.activeCommand.lootId === o.id)),
    );
  }

  /**
   * The soldier and item with the shortest time through pickup, loaded walk
   * and extraction. The Heavy carries only when the others are not enough.
   */
  private fetch(state: GameState): Command | null {
    if (this.cannotWin(state)) return null;
    const floor = this.onTheFloor(state).filter(
      (o) =>
        o.kind === "Recover" &&
        o.visible &&
        o.targetCell &&
        // No new disk orders while the hive is in view
        !this.hiveInView &&
        !this.taken(state, o),
    );
    if (floor.length === 0) return null;
    const free = this.soldiers(state).filter((u) => !this.busy(state, u));
    const artifacts = this.onTheFloor(state).filter(
      (o) => o.carryRequired,
    ).length;
    const home = this.exit(state);
    const enemies = this.visibleEnemies(state);
    let best: { unit: Unit; o: Objective; time: number } | null = null;
    for (const o of floor) {
      if (!o.targetCell) continue;
      const at = cellCenter(o.targetCell);
      if (enemies.some((e) => distance(e.pos, at) <= PICKUP_CLEAR_RANGE))
        continue;
      let hands = free.filter((u) => !o.carryRequired || !u.carriedObjectiveId);
      if (o.carryRequired) {
        const light = hands.filter((u) => u.archetypeId !== "heavy");
        if (light.length >= artifacts) hands = light;
      } else {
        const unloaded = hands.filter((u) => !u.carriedObjectiveId);
        if (unloaded.length > 0) hands = unloaded;
      }
      for (const unit of hands) {
        if (
          enemies.some((e) => distance(e.pos, unit.pos) <= PICKUP_CLEAR_RANGE)
        )
          continue;
        let time = this.path(state, unit.pos, at) / unit.stats.speed;
        if (o.carryRequired && home) {
          time += this.path(state, at, home) / this.loadedSpeed(unit);
        }
        if (!best || time < best.time) best = { unit, o, time };
      }
    }
    if (!best) return null;
    return {
      type: CommandType.PICKUP,
      unitIds: [best.unit.id],
      lootId: asLootId(best.o.id),
    };
  }

  /** Escort and carry rules take the place of the convoy. */
  protected override convoy(state: GameState): Command | null {
    this.posted.clear();
    if (this.retreating) return null;
    const vip = this.freedVip(state);
    if (vip) return this.escort(state, vip);
    if (this.tactics.rushHive) this.aimAtHive(state);
    // Fetching and rescuing outrank covering the way home
    return this.siege(state) ?? this.objectives(state) ?? this.haul(state);
  }

  protected override convoying(state: GameState): boolean {
    return !!this.freedVip(state) || this.carriers(state).length > 0;
  }

  private escortOrder(units: Unit[], target: Unit): Command | null {
    const followers = units.filter(
      (u) =>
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

  private moveTo(unit: Unit, cell: Vector2): Command | null {
    if (MathUtils.sameCellPosition(unit.pos, cell)) return null;
    const cmd = unit.activeCommand;
    if (
      cmd?.type === CommandType.MOVE_TO &&
      MathUtils.sameCellPosition(cmd.target, cell)
    )
      return null;
    return {
      type: CommandType.MOVE_TO,
      unitIds: [unit.id],
      target: cellCenter(cell),
    };
  }

  /** The cell `ahead` steps from the VIP towards the exit, never the exit. */
  private screenCell(state: GameState, vip: Unit, home: Vector2): Vector2 {
    const steps = this.field(state, home);
    let at = cellOf(vip.pos);
    for (let i = 0; i < SCREEN_AHEAD; i++) {
      const here = steps.get(key(at));
      if (here === undefined || here <= 1) break;
      const { x, y } = at;
      const next = [
        { x: x + 1, y },
        { x: x - 1, y },
        { x, y: y + 1 },
        { x, y: y - 1 },
      ].find(
        (c) =>
          steps.get(key(c)) === here - 1 &&
          this.grid?.canMove({ fromX: x, fromY: y, toX: c.x, toY: c.y }),
      );
      if (!next) break;
      at = next;
    }
    return at;
  }

  /**
   * Rule 2 once the VIP is free: one bodyguard stays; until the exit is known
   * one other looks for it and the rest stay with the VIP; then the others go
   * ahead on the way there and hold it.
   */
  private escort(state: GameState, vip: Unit): Command | null {
    const soldiers = this.soldiers(state);
    const usable = soldiers.filter(
      (u) =>
        u.state !== UnitState.Channeling &&
        u.activeCommand?.type !== CommandType.USE_ITEM,
    );
    const guard =
      usable.find(
        (u) =>
          u.activeCommand?.type === CommandType.ESCORT_UNIT &&
          u.activeCommand.targetId === vip.id,
      ) ??
      [...usable].sort(
        (a, b) => distance(a.pos, vip.pos) - distance(b.pos, vip.pos),
      )[0];
    for (const u of soldiers) this.posted.add(u.id);
    if (!guard) return null;
    const order = this.escortOrder([guard], vip);
    if (order) return order;
    const others = usable.filter((u) => u !== guard);
    const home = this.exit(state);
    if (!home) {
      // Whoever is already off on their own is the one looking
      const scout = others.find((u) => u.aiEnabled !== false) ?? others[0];
      if (!scout) return null;
      return (
        this.scout(scout) ??
        this.escortOrder(
          others.filter((u) => u !== scout),
          vip,
        )
      );
    }
    const post = this.screenCell(state, vip, home);
    for (const u of others) {
      const move = this.moveTo(u, post);
      if (move) return move;
    }
    return null;
  }

  private stop(unit: Unit): Command | null {
    this.posted.add(unit.id);
    return unit.activeCommand || unit.aiEnabled !== false
      ? { type: CommandType.STOP, unitIds: [unit.id] }
      : null;
  }

  /**
   * Artifacts are still missing: one free soldier searches and everyone else,
   * carriers included, stays with them. The searcher stops while nobody is
   * within cover.
   */
  private search(
    state: GameState,
    soldiers: Unit[],
    free: Unit[],
  ): Command | null {
    const scout =
      free.find((u) => u.id === this.scoutId) ??
      [...free].sort((a, b) => b.stats.speed - a.stats.speed)[0];
    this.scoutId = scout.id;
    const party = soldiers.filter((u) => u !== scout && !this.busy(state, u));
    for (const u of party) this.posted.add(u.id);
    const order = this.escortOrder(party, scout);
    if (order) return order;
    if (
      party.length > 0 &&
      party.every((u) => this.path(state, u.pos, scout.pos) > COVER_PATH)
    ) {
      return this.stop(scout);
    }
    return this.scout(scout);
  }

  /**
   * Rule 4: every carrier walks out at once. The one with the longest way
   * keeps a free gun beside them and waits for it and for nothing else.
   */
  private haul(state: GameState): Command | null {
    const carriers = this.carriers(state);
    if (carriers.length === 0) return null;
    const soldiers = this.soldiers(state);
    const left = this.cannotWin(state) ? [] : this.onTheFloor(state);
    const home = this.exit(state);
    const free = soldiers.filter(
      (u) => !u.carriedObjectiveId && !this.busy(state, u),
    );
    if (
      this.tactics.holdCarriers &&
      free.length > 0 &&
      left.some((o) => o.carryRequired)
    ) {
      return this.search(state, soldiers, free);
    }
    const lead = [...carriers].sort(
      (a, b) => this.homeTime(state, b) - this.homeTime(state, a),
    )[0];
    // While something is still on the floor, one gun covers and the rest look
    const near = [...free].sort(
      (a, b) =>
        this.path(state, a.pos, lead.pos) - this.path(state, b.pos, lead.pos),
    );
    const current = free.find(
      (u) =>
        u.activeCommand?.type === CommandType.ESCORT_UNIT &&
        u.activeCommand.targetId === lead.id,
    );
    const guards = left.length > 0 ? [current ?? near[0]] : free;
    const cover = guards.filter((u): u is Unit => !!u);
    const atDoor = home && this.path(state, lead.pos, home) <= EXIT_HOLD_PATH;

    if (cover.length > 0) {
      if (atDoor) {
        for (const u of cover) {
          const order = MathUtils.sameCellPosition(u.pos, home)
            ? this.moveTo(u, cellOf(lead.pos))
            : this.stop(u);
          if (order) return order;
        }
      } else {
        const order = this.escortOrder(cover, lead);
        if (order) return order;
      }
    }

    const waiting =
      !atDoor &&
      cover.length > 0 &&
      cover.every((u) => this.path(state, u.pos, lead.pos) > COVER_PATH);
    for (const carrier of carriers) {
      if (
        carrier.state === UnitState.Channeling ||
        carrier.activeCommand?.type === CommandType.USE_ITEM ||
        carrier.activeCommand?.type === CommandType.PICKUP
      )
        continue;
      if (!home) {
        const order = carrier === lead ? this.scout(carrier) : null;
        if (order) return order;
        continue;
      }
      if (carrier === lead && waiting) {
        const order = this.stop(carrier);
        if (order) return order;
        continue;
      }
      if (carrier.activeCommand?.type !== CommandType.EXTRACT) {
        return { type: CommandType.EXTRACT, unitIds: [carrier.id] };
      }
    }
    if (left.length === 0) return null;
    // Whoever is not covering goes on looking
    for (const u of free) {
      if (cover.includes(u)) continue;
      const order = this.scout(u);
      if (order) return order;
    }
    return null;
  }

  protected override extract(state: GameState): Command | null {
    if (this.retreating || this.convoying(state)) return null;
    return super.extract(state);
  }

  /** Nobody is told to hold fire. */
  protected override engagement(): Command | null {
    return null;
  }

  protected override explore(state: GameState): Command | null {
    return super.explore({
      ...state,
      units: state.units.filter((u) => !this.posted.has(u.id)),
    });
  }

  /** A mine or a sentry, never both: each is to be tried on its own. */
  protected override deploy(
    state: GameState,
    room: SingleDoorRoom,
    gathered: Unit[],
    back: Vector2 | null,
  ): Command | null {
    const hasMine = (state.squadInventory["mine"] ?? 0) > 0;
    if (!hasMine && !this.usedMine) {
      return super.deploy(state, room, gathered, back);
    }
    if (!hasMine || !back || this.mined.has(room.roomId)) return null;
    this.usedMine = true;
    this.mined.add(room.roomId);
    return {
      type: CommandType.USE_ITEM,
      unitIds: [gathered[0].id],
      itemId: asItemId("mine"),
      target: cellCenter(room.outside),
    };
  }
}

/**
 * The mission types on which the tactical player follows the plan's rules; on
 * the others it keeps the convoy rules. `--override player.rules=0|1` forces
 * one or the other everywhere.
 */
export const PLAN_RULE_MISSIONS: readonly MissionType[] =
  Object.values(MissionType);

export function createPlayer(
  name: PlayerName,
  mission: MissionType = MissionType.Default,
  rules?: number,
  tactics: Tactics = {},
): AutomatedPlayer {
  if (name !== "tactical") return new AutonomousPlayer();
  const plan = rules ?? Number(PLAN_RULE_MISSIONS.includes(mission));
  return plan ? new PlanPlayer(tactics) : new TacticalPlayer();
}
