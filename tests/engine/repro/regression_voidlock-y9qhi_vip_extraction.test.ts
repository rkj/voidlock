import { describe, expect, it } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { CommandType, MissionType, UnitState } from "@src/shared/types";

const exit = { x: 9, y: 9 };
const onExit = { x: 9.5, y: 9.5 };

function setup() {
  const engine = makeEngine({
    seed: 123,
    map: makeFloorMap(10, 10, { extraction: exit, spawnPoints: [] }),
    squadConfig: {
      soldiers: Array.from({ length: 4 }, () => ({ archetypeId: "assault" })),
      inventory: {},
    },
    missionType: MissionType.EscortVIP,
  });
  const state = engine.getRawState();
  const vip = state.units.find((unit) => unit.archetypeId === "vip")!;
  const soldiers = state.units.filter((unit) => unit.archetypeId !== "vip");
  // Run 6 had no exported seed. Reconstruct the observed last tick.
  state.t = 29_384;
  for (const unit of [...soldiers, vip]) {
    engine.updateUnit(unit.id, {
      pos: onExit,
      aiEnabled: true,
      awaitingRescue: false,
      state: UnitState.Channeling,
      channeling: {
        action: "Extract",
        remaining: unit.id === vip.id ? 48 : 16,
        totalDuration: 5000,
      },
      activeCommand: undefined,
    });
  }
  const unit = (id: string) => engine.getRawState().units.find((u) => u.id === id)!;
  return { engine, soldiers, vip, unit };
}

describe("voidlock-y9qhi: extraction gives the VIP time to finish", () => {
  it("keeps the automatic squad on the exit at 29.4 s and lets the VIP out first", () => {
    const { engine, soldiers, vip, unit } = setup();

    engine.update(16);

    expect(engine.getRawState().t).toBe(29_400);
    expect(engine.getRawState().status).toBe("Playing");
    expect(unit(vip.id).state).toBe(UnitState.Channeling);
    expect(soldiers.map(({ id }) => unit(id).state)).toContain(UnitState.Channeling);

    engine.update(16);
    engine.update(16);
    expect(unit(vip.id).state).toBe(UnitState.Extracted);
    engine.update(16);
    expect(engine.getRawState().status).toBe("Won");
    expect(soldiers.every(({ id }) => unit(id).state === UnitState.Extracted)).toBe(true);
  });

  it.each(["finish", "stop", "move", "die"] as const)(
    "resolves when the sole remaining VIP's channel can %s",
    (outcome) => {
      const { engine, soldiers, vip, unit } = setup();
      for (const soldier of soldiers) {
        engine.updateUnit(soldier.id, { state: UnitState.Extracted, channeling: undefined });
      }

      engine.update(16);
      expect(engine.getRawState().status).toBe("Playing");

      if (outcome === "stop") {
        engine.applyCommand({ type: CommandType.STOP, unitIds: [vip.id] });
      }
      if (outcome === "move") engine.updateUnit(vip.id, { pos: { x: 8.5, y: 9.5 } });
      if (outcome === "die") engine.updateUnit(vip.id, { hp: 0 });
      engine.update(16);
      if (outcome === "finish") {
        expect(engine.getRawState().status).toBe("Playing");
        engine.update(16);
        expect(unit(vip.id).state).toBe(UnitState.Extracted);
      }
      expect(engine.getRawState().status).toBe(outcome === "finish" ? "Won" : "Lost");
    },
  );

  it.each([false, true])(
    "distinguishes an individual Extract order from Extract All (%s)",
    (group) => {
      const { engine, soldiers, vip, unit } = setup();
      const [soldier] = soldiers;
      engine.updateUnit(vip.id, { channeling: { action: "Extract", remaining: 9000, totalDuration: 9000 } });
      for (const { id } of soldiers) {
        engine.updateUnit(id, { state: UnitState.Idle, channeling: undefined });
      }
      engine.applyCommand({
        type: CommandType.EXTRACT,
        unitIds: group ? [...soldiers.map(({ id }) => id), vip.id] : [soldier.id],
      });

      engine.update(16);
      const started = unit(soldier.id).channeling!;
      expect(started.action).toBe("Extract");
      engine.updateUnit(soldier.id, { channeling: { ...started, remaining: 16 } });
      engine.update(16);

      expect(unit(vip.id).state).not.toBe(UnitState.Extracted);
      expect(unit(soldier.id).state).toBe(group ? UnitState.Channeling : UnitState.Extracted);
    },
  );
});
