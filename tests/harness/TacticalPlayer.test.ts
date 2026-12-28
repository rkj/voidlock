import { describe, it, expect } from "vitest";
import { createPlayer, PlanPlayer } from "@src/harness/PlanPlayer";
import { singleDoorRooms, TacticalPlayer } from "@src/harness/TacticalPlayer";
import {
  BoundaryType,
  CellType,
  CommandType,
  EnemyType,
  UnitState,
} from "@src/shared/types";
import type {
  Enemy,
  GameState,
  MapDefinition,
  Objective,
  Unit,
} from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";
import { asEnemyId, asUnitId } from "@src/shared/types/ids";

const WIDTH = 10;

/** A one-row corridor with every cell open to the next, all of it in view. */
function corridor(): MapDefinition {
  const cells = Array.from({ length: WIDTH }, (_, x) => ({
    x,
    y: 0,
    type: CellType.Floor,
    roomId: "corridor-0",
  }));
  const boundaries = Array.from({ length: WIDTH - 1 }, (_, x) => ({
    x1: x,
    y1: 0,
    x2: x + 1,
    y2: 0,
    type: BoundaryType.Open,
  }));
  return {
    width: WIDTH,
    height: 1,
    cells,
    boundaries,
    extraction: { x: 0, y: 0 },
  };
}

/** The corridor with its last three cells a room behind a closed door. */
function singleDoorCorridor(): MapDefinition {
  const map = corridor();
  map.cells = map.cells.map((c) => (c.x >= 7 ? { ...c, roomId: "room-0" } : c));
  map.boundaries = map.boundaries?.map((b) =>
    b.x1 === 6 ? { ...b, type: BoundaryType.Door, doorId: "door-0" } : b,
  );
  map.doors = [
    {
      id: "door-0",
      segment: [
        { x: 6, y: 0 },
        { x: 7, y: 0 },
      ],
      orientation: "Vertical",
      state: "Closed",
      hp: 100,
      maxHp: 100,
      openDuration: 1,
    },
  ] as MapDefinition["doors"];
  return map;
}

function soldier(id: string, x: number, extra: Partial<Unit> = {}): Unit {
  return {
    id: asUnitId(id),
    archetypeId: "assault",
    pos: { x: x + 0.5, y: 0.5 },
    hp: 100,
    maxHp: 100,
    state: UnitState.Idle,
    aiEnabled: true,
    engagementPolicy: "ENGAGE",
    engagementPolicySource: "Manual",
    commandQueue: [],
    ...extra,
  } as Unit;
}

function enemy(id: string, x: number, type = EnemyType.XenoMite): Enemy {
  return {
    id: asEnemyId(id),
    pos: { x: x + 0.5, y: 0.5 },
    hp: 50,
    maxHp: 50,
    type,
  } as Enemy;
}

const PENDING: Objective = {
  id: "obj-hive",
  kind: "Kill",
  state: "Pending",
  targetEnemyId: "enemy-hive",
};

function state(extra: Partial<GameState> = {}, map = corridor()): GameState {
  return {
    t: 0,
    status: "Playing",
    map,
    units: [soldier("a", 1)],
    enemies: [],
    loot: [],
    objectives: [PENDING],
    gridState: new Uint8Array(map.width * map.height).fill(3),
    squadInventory: { medkit: 2, frag_grenade: 2 },
    ...extra,
  } as GameState;
}

const decide = (s: GameState) => new TacticalPlayer().decide(s);

describe("TacticalPlayer (voidlock-s803n)", () => {
  it("throws a grenade at two neighbouring enemies", () => {
    const command = decide(
      state({ enemies: [enemy("e1", 5), enemy("e2", 6)] }),
    );
    expect(command).toMatchObject({
      type: CommandType.USE_ITEM,
      itemId: "frag_grenade",
    });
  });

  it("throws at a lone hive", () => {
    const command = decide(
      state({ enemies: [enemy("enemy-hive", 7, EnemyType.Hive)] }),
    );
    expect(command).toMatchObject({
      itemId: "frag_grenade",
      targetUnitId: "enemy-hive",
    });
  });

  it("never throws at a cell that holds a soldier, nor at what it cannot see", () => {
    const enemies = [enemy("e1", 1), enemy("e2", 1)];
    expect(decide(state({ enemies }))?.type).not.toBe(CommandType.USE_ITEM);
    const unseen = state({ enemies: [enemy("e1", 5), enemy("e2", 6)] });
    unseen.gridState.fill(2);
    expect(decide(unseen)?.type).not.toBe(CommandType.USE_ITEM);
  });

  it("heals a badly hurt soldier only with no enemy in sight", () => {
    const units = [soldier("a", 1, { hp: 40 })];
    expect(decide(state({ units }))).toMatchObject({
      itemId: "medkit",
      unitIds: ["a"],
    });
    expect(decide(state({ units, enemies: [enemy("e1", 6)] }))?.type).not.toBe(
      CommandType.USE_ITEM,
    );
  });

  it("extracts once the objectives are complete", () => {
    const objectives: Objective[] = [{ ...PENDING, state: "Completed" }];
    expect(decide(state({ objectives }))).toEqual({
      type: CommandType.EXTRACT,
      unitIds: ["a"],
    });
  });

  it("extracts the survivors of a mission that cannot be won", () => {
    const objectives: Objective[] = [
      {
        id: "artifact-0",
        kind: "Recover",
        state: "Pending",
        carryRequired: true,
      },
      {
        id: "artifact-1",
        kind: "Recover",
        state: "Pending",
        carryRequired: true,
      },
    ];
    expect(decide(state({ objectives }))?.type).toBe(CommandType.EXTRACT);
  });

  it("sends a free soldier to a visible objective", () => {
    const objectives: Objective[] = [
      {
        id: "intel-0",
        kind: "Recover",
        state: "Pending",
        visible: true,
        targetCell: { x: 8, y: 0 },
      },
    ];
    const units = [soldier("a", 1), soldier("b", 6)];
    expect(decide(state({ objectives, units }))).toEqual({
      type: CommandType.PICKUP,
      unitIds: ["b"],
      lootId: "intel-0",
    });
  });

  it("goes to the VIP, then walks the VIP out", () => {
    const vip = soldier("vip-1", 8, {
      archetypeId: "vip",
      awaitingRescue: true,
      aiEnabled: false,
    });
    const units = [soldier("a", 6), vip];
    expect(decide(state({ units }))).toMatchObject({
      type: CommandType.MOVE_TO,
      unitIds: ["a"],
    });
    const rescued = [soldier("a", 6), { ...vip, awaitingRescue: false }];
    expect(decide(state({ units: rescued }))).toMatchObject({
      type: CommandType.ESCORT_UNIT,
      unitIds: ["a"],
      targetId: "vip-1",
    });
  });

  it("stops engaging while hauling an artifact out", () => {
    const units = [soldier("a", 5, { carriedObjectiveId: "artifact-0" })];
    const objectives: Objective[] = [
      {
        id: "artifact-0",
        kind: "Recover",
        state: "Pending",
        carryRequired: true,
      },
    ];
    expect(decide(state({ units, objectives }))?.type).toBe(
      CommandType.EXTRACT,
    );
    const walking: Unit[] = [
      {
        ...units[0],
        activeCommand: {
          type: CommandType.EXTRACT,
          unitIds: [units[0].id],
        },
      },
    ];
    expect(decide(state({ units: walking, objectives }))).toMatchObject({
      type: CommandType.SET_ENGAGEMENT,
      mode: "IGNORE",
    });
  });

  it("walks every carrier out together", () => {
    const units = [
      soldier("a", 3, { carriedObjectiveId: "artifact-0" }),
      soldier("b", 4),
      soldier("c", 5),
    ];
    const objectives: Objective[] = [
      {
        id: "artifact-0",
        kind: "Recover",
        state: "Pending",
        carryRequired: true,
      },
    ];
    expect(decide(state({ units, objectives }))).toEqual({
      type: CommandType.ESCORT_UNIT,
      unitIds: ["b", "c"],
      targetId: "a",
    });
  });

  it("holds a carrier with the searcher until every artifact is in hand", () => {
    const units = [
      soldier("a", 3, {
        carriedObjectiveId: "artifact-0",
        stats: { speed: 20 } as Unit["stats"],
      }),
      soldier("b", 4, { stats: { speed: 20 } as Unit["stats"] }),
      soldier("c", 5, { stats: { speed: 25 } as Unit["stats"] }),
    ];
    const artifact = (id: string): Objective => ({
      id,
      kind: "Recover",
      state: "Pending",
      carryRequired: true,
    });
    const objectives = [artifact("artifact-0"), artifact("artifact-1")];
    const held = createPlayer("tactical", undefined, undefined, {
      holdCarriers: true,
    });
    expect(held.decide(state({ units, objectives }))).toEqual({
      type: CommandType.ESCORT_UNIT,
      unitIds: ["a", "b"],
      targetId: "c",
    });
    // With the last one in hand, everyone walks out
    const loaded = [
      units[0],
      soldier("b", 4, {
        carriedObjectiveId: "artifact-1",
        stats: { speed: 20 } as Unit["stats"],
      }),
      units[2],
    ];
    expect(held.decide(state({ units: loaded, objectives }))).toMatchObject({
      type: CommandType.ESCORT_UNIT,
      unitIds: ["c"],
    });
  });

  it("sends two shooters to firing cells once the hive is seen", () => {
    const gun = { speed: 20, attackRange: 4 } as Unit["stats"];
    const units = [
      soldier("a", 0, { stats: gun }),
      soldier("b", 1, { stats: gun }),
      soldier("c", 0, { stats: gun }),
    ];
    const enemies = [enemy("hive", 8, EnemyType.Hive)];
    const player = createPlayer("tactical", undefined, undefined, {
      rushHive: true,
    });
    // The first order goes to one of the two nearest, to the range limit
    const squadInventory = { frag_grenade: 0 };
    expect(player.decide(state({ units, enemies, squadInventory }))).toEqual({
      type: CommandType.MOVE_TO,
      unitIds: ["a"],
      target: cellCenter({ x: 4, y: 0 }),
    });
  });

  it("does not extract while an artifact is on the floor", () => {
    const units = [
      soldier("a", 2, { carriedObjectiveId: "artifact-0" }),
      soldier("b", 3),
    ];
    const artifact = (id: string): Objective => ({
      id,
      kind: "Recover",
      state: "Pending",
      carryRequired: true,
      visible: true,
      targetCell: { x: 5, y: 0 },
    });
    const objectives = [artifact("artifact-0"), artifact("artifact-1")];
    const player = new TacticalPlayer();
    // The one with free hands leads, the carrier stays with them
    expect(player.decide(state({ units, objectives }))).toEqual({
      type: CommandType.ESCORT_UNIT,
      unitIds: ["a"],
      targetId: "b",
    });
    const following: Unit[] = [
      {
        ...units[0],
        activeCommand: {
          type: CommandType.ESCORT_UNIT,
          unitIds: [units[0].id],
          targetId: units[1].id,
        },
      },
      units[1],
    ];
    expect(player.decide(state({ units: following, objectives }))).toEqual({
      type: CommandType.PICKUP,
      unitIds: ["b"],
      lootId: "artifact-1",
    });
  });

  it("gets the survivors out once most of the squad is dead", () => {
    const dead = { hp: 0, state: UnitState.Dead };
    const units = [
      soldier("a", 3),
      soldier("b", 4, dead),
      soldier("c", 4, dead),
      soldier("d", 4, dead),
    ];
    expect(decide(state({ units }))).toEqual({
      type: CommandType.EXTRACT,
      unitIds: ["a"],
    });
    const half = [units[0], soldier("b", 4), units[2], units[3]];
    expect(decide(state({ units: half }))?.type).not.toBe(CommandType.EXTRACT);
  });

  it("retreats when all are badly hurt and the medkits are gone", () => {
    const units = [soldier("a", 3, { hp: 30 }), soldier("b", 4, { hp: 35 })];
    const squadInventory = { medkit: 0 };
    expect(decide(state({ units, squadInventory }))?.type).toBe(
      CommandType.EXTRACT,
    );
  });

  it("uses a stimpack on a hurt soldier under fire", () => {
    const units = [soldier("a", 1, { hp: 40 }), soldier("b", 2)];
    const squadInventory = { medkit: 2, stimpack: 1 };
    const enemies = [enemy("e1", 6)];
    expect(decide(state({ units, enemies, squadInventory }))).toMatchObject({
      itemId: "stimpack",
      unitIds: ["a"],
    });
  });

  it("calls a straggler back to the squad", () => {
    const units = [soldier("a", 0), soldier("b", 1), soldier("c", 9)];
    expect(decide(state({ units }))).toMatchObject({
      type: CommandType.MOVE_TO,
      unitIds: ["c"],
    });
  });

  it("sets up at the only door of an unseen room, then moves on", () => {
    const map = singleDoorCorridor();
    expect(singleDoorRooms(map)).toEqual([
      { roomId: "room-0", doorId: "door-0", outside: { x: 6, y: 0 } },
    ]);

    const player = new TacticalPlayer();
    const units = [soldier("a", 5), soldier("b", 6)];
    const s = state({ units }, map);
    s.gridState.fill(0, 7);
    expect(player.decide(s)).toMatchObject({
      type: CommandType.OVERWATCH_POINT,
      unitIds: ["a", "b"],
    });
    const holding = units.map((u) => ({
      ...u,
      aiEnabled: false,
      activeCommand: {
        type: CommandType.OVERWATCH_POINT,
        unitIds: [u.id],
        target: { x: 6.5, y: 0.5 },
      },
    })) as Unit[];
    expect(player.decide({ ...s, t: 2000, units: holding })).toBeNull();
    expect(player.decide({ ...s, t: 4000, units: holding })).toEqual({
      type: CommandType.EXPLORE,
      unitIds: ["a", "b"],
    });
  });

  it("mines the door and sets a sentry behind it before standing watch", () => {
    const map = singleDoorCorridor();
    const units = [soldier("a", 5), soldier("b", 6)];
    const s = state({ units, squadInventory: { mine: 1, sentry_mk1: 1 } }, map);
    s.gridState.fill(0, 7);
    const player = new TacticalPlayer();
    expect(player.decide(s)).toMatchObject({
      itemId: "mine",
      target: { x: 6.5, y: 0.5 },
    });
    expect(player.decide(s)).toMatchObject({
      itemId: "sentry_mk1",
      target: { x: 5.5, y: 0.5 },
    });
    // Nobody waits on the mine
    expect(player.decide(s)).toMatchObject({
      type: CommandType.OVERWATCH_POINT,
      target: { x: 5.5, y: 0.5 },
    });
  });

  it("turns the AI back on for a soldier left standing", () => {
    const units = [soldier("a", 1, { aiEnabled: false })];
    expect(decide(state({ units }))).toEqual({
      type: CommandType.EXPLORE,
      unitIds: ["a"],
    });
  });
});

describe("PlanPlayer (tuning plan rules 1 to 5)", () => {
  const artifact = (id: string, x: number): Objective => ({
    id,
    kind: "Recover",
    state: "Pending",
    carryRequired: true,
    visible: true,
    targetCell: { x, y: 0 },
  });
  const held: Objective = {
    id: "artifact-0",
    kind: "Recover",
    state: "Pending",
    carryRequired: true,
  };
  const stats = (speed: number) => ({ stats: { speed } }) as Partial<Unit>;
  const escorting = (u: Unit, targetId: Unit["id"]): Unit => ({
    ...u,
    activeCommand: {
      type: CommandType.ESCORT_UNIT,
      unitIds: [u.id],
      targetId,
    },
  });
  const plan = (s: GameState) => new PlanPlayer().decide(s);

  it("gives the artifact to the soldier who brings it home soonest", () => {
    const units = [
      soldier("slow", 5, stats(12)),
      soldier("fast", 3, stats(30)),
    ];
    const objectives = [artifact("artifact-0", 6)];
    expect(plan(state({ units, objectives }))).toMatchObject({
      type: CommandType.PICKUP,
      unitIds: ["fast"],
    });
  });

  it("leaves the Heavy as cover while lighter hands are enough", () => {
    const units = [
      soldier("h", 5, { archetypeId: "heavy", ...stats(20) }),
      soldier("s", 1, stats(20)),
    ];
    const objectives = [artifact("artifact-0", 6)];
    expect(plan(state({ units, objectives }))).toMatchObject({
      unitIds: ["s"],
    });
  });

  it("deals with an enemy beside the artifact before picking it up", () => {
    const units = [soldier("a", 1, stats(20))];
    const command = plan(
      state({
        units,
        objectives: [artifact("artifact-0", 6)],
        enemies: [enemy("e1", 8)],
        squadInventory: {},
      }),
    );
    expect(command?.type).not.toBe(CommandType.PICKUP);
  });

  it("covers the carrier and never tells them to hold fire", () => {
    const carrier = soldier("a", 8, {
      carriedObjectiveId: "artifact-0",
      ...stats(10),
    });
    const gun = soldier("b", 7, stats(20));
    const player = new PlanPlayer();
    expect(
      player.decide(state({ units: [carrier, gun], objectives: [held] })),
    ).toMatchObject({
      type: CommandType.ESCORT_UNIT,
      unitIds: ["b"],
      targetId: "a",
    });
    const units = [carrier, escorting(gun, carrier.id)];
    expect(player.decide(state({ units, objectives: [held] }))).toEqual({
      type: CommandType.EXTRACT,
      unitIds: ["a"],
    });
  });

  it("waits only for a gun more than two cells behind", () => {
    const carrier = soldier("a", 8, {
      carriedObjectiveId: "artifact-0",
      activeCommand: {
        type: CommandType.EXTRACT,
        unitIds: [asUnitId("a")],
      },
      ...stats(10),
    });
    const gun = escorting(soldier("b", 4, stats(20)), carrier.id);
    expect(plan(state({ units: [carrier, gun], objectives: [held] }))).toEqual({
      type: CommandType.STOP,
      unitIds: ["a"],
    });
  });

  it("keeps the cover out of the exit cell", () => {
    const carrier = soldier("a", 2, {
      carriedObjectiveId: "artifact-0",
      ...stats(10),
    });
    const gun = escorting(soldier("b", 1, stats(20)), carrier.id);
    expect(plan(state({ units: [carrier, gun], objectives: [held] }))).toEqual({
      type: CommandType.STOP,
      unitIds: ["b"],
    });
  });

  it("sends two to the VIP, then leaves a bodyguard and looks for the exit", () => {
    const vip = soldier("vip-1", 8, {
      archetypeId: "vip",
      awaitingRescue: true,
      aiEnabled: false,
    });
    const squad = [
      soldier("a", 6, stats(20)),
      soldier("b", 5, stats(20)),
      soldier("c", 1, stats(20)),
    ];
    const player = new PlanPlayer();
    const first = player.decide(state({ units: [...squad, vip] }));
    expect(first).toMatchObject({
      type: CommandType.MOVE_TO,
      unitIds: ["a"],
    });
    const going: Unit = {
      ...squad[0],
      activeCommand: {
        type: CommandType.MOVE_TO,
        unitIds: [squad[0].id],
        target: cellCenter({ x: 8, y: 0 }),
      },
    };
    expect(
      player.decide(state({ units: [going, squad[1], squad[2], vip] })),
    ).toMatchObject({ type: CommandType.MOVE_TO, unitIds: ["b"] });

    const freed = { ...vip, awaitingRescue: false };
    const unseenExit = state({ units: [...squad, freed] });
    unseenExit.gridState[0] = 0;
    expect(player.decide(unseenExit)).toEqual({
      type: CommandType.ESCORT_UNIT,
      unitIds: ["a"],
      targetId: "vip-1",
    });
  });

  it("screens ahead of the VIP once the exit is known, without ordering them", () => {
    const vip = soldier("vip-1", 8, { archetypeId: "vip" });
    const guard = escorting(soldier("a", 8), vip.id);
    const command = plan(state({ units: [guard, soldier("b", 9), vip] }));
    expect(command).toMatchObject({
      type: CommandType.MOVE_TO,
      unitIds: ["b"],
      target: { x: 5.5, y: 0.5 },
    });
  });

  it("does not give up the last artifact when one soldier is left", () => {
    const dead = { hp: 0, state: UnitState.Dead };
    const units = [
      soldier("a", 3, stats(20)),
      soldier("b", 4, dead),
      soldier("c", 4, dead),
    ];
    const objectives = [artifact("artifact-0", 6)];
    expect(plan(state({ units, objectives }))?.type).toBe(CommandType.PICKUP);
  });

  it("is chosen or set aside by player.rules", () => {
    expect(createPlayer("tactical", undefined, 1)).toBeInstanceOf(PlanPlayer);
    expect(createPlayer("tactical", undefined, 0)).not.toBeInstanceOf(
      PlanPlayer,
    );
    expect(createPlayer("tactical", undefined, 0)).toBeInstanceOf(
      TacticalPlayer,
    );
  });
});
