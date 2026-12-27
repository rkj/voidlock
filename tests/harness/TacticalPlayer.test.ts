import { describe, it, expect } from "vitest";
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
    expect(decide(state({ units, objectives }))).toMatchObject({
      type: CommandType.SET_ENGAGEMENT,
      mode: "IGNORE",
    });
    const quiet = [{ ...units[0], engagementPolicy: "IGNORE" as const }];
    expect(decide(state({ units: quiet, objectives }))?.type).toBe(
      CommandType.EXTRACT,
    );
  });

  it("calls a straggler back to the squad", () => {
    const units = [soldier("a", 0), soldier("b", 1), soldier("c", 9)];
    expect(decide(state({ units }))).toMatchObject({
      type: CommandType.MOVE_TO,
      unitIds: ["c"],
    });
  });

  it("sets up at the only door of an unseen room, then moves on", () => {
    const map = corridor();
    map.cells = map.cells.map((c) =>
      c.x >= 7 ? { ...c, roomId: "room-0" } : c,
    );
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

  it("turns the AI back on for a soldier left standing", () => {
    const units = [soldier("a", 1, { aiEnabled: false })];
    expect(decide(state({ units }))).toEqual({
      type: CommandType.EXPLORE,
      unitIds: ["a"],
    });
  });
});
