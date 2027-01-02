import { describe, expect, it } from "vitest";
import { CommandType, UnitState } from "@src/shared/types";
import type { MapDefinition, Unit } from "@src/shared/types";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockEnemy, createMockUnit } from "@tests/helpers/MockFactory";

const exit = { x: 2, y: 1 };
const onExit = { x: 2.5, y: 1.5 };

function camper(distance = 2) {
  return createMockEnemy({
    pos: { x: onExit.x + distance, y: onExit.y },
    speed: 0,
    damage: 0,
    hp: 1000,
    maxHp: 1000,
  });
}

function setup(soldier: Partial<Unit> = {}, map: Partial<MapDefinition> = {}) {
  const engine = makeEngine({
    map: makeFloorMap(7, 3, { spawnPoints: [], extraction: exit, ...map }),
    baseEnemyCount: 0,
  });
  engine.setUnits([createMockUnit({
    pos: onExit, aiEnabled: true, engagementPolicy: "IGNORE", ...soldier,
  })]);
  engine.setEnemies([camper()]);
  const unit = () => engine.getState(true).units[0];
  return { engine, unit };
}

describe("voidlock-tw4g9: waiting at extraction", () => {
  it("waits even after the AI orders itself out, then obeys a player immediately", () => {
    const { engine, unit } = setup();
    engine.update(160);
    expect(unit().activeCommand?.type).toBe(CommandType.EXTRACT);
    expect(unit().extractionBlockedByThreat).toBe(true);
    expect(unit().channeling).toBeUndefined();

    engine.applyCommand({
      type: CommandType.EXTRACT, unitIds: [unit().id], label: "Ewakuacja",
    });
    // The HUD can refresh before the next tick, including while paused.
    expect(unit().extractionBlockedByThreat).toBeFalsy();
    engine.update(16);
    expect(engine.getState(true).enemies).toHaveLength(1);
    expect(unit().channeling?.action).toBe("Extract");
    expect(unit().extractionBlockedByThreat).toBeFalsy();
  });

  it("warns while defending and starts on its own once the enemy leaves", () => {
    const { engine, unit } = setup({ engagementPolicy: "ENGAGE" });
    engine.update(160);
    expect(unit().state).toBe(UnitState.Attacking);
    expect(unit().extractionBlockedByThreat).toBe(true);
    engine.clearEnemies();
    engine.update(16);
    expect(unit().channeling?.action).toBe("Extract");
    expect(unit().extractionBlockedByThreat).toBeFalsy();
  });

  it.each([2.99, 3, 3.01])("uses a strict three-cell radius at %s", (distance) => {
    const { engine, unit } = setup();
    engine.setEnemies([camper(distance)]);
    engine.update(16);
    expect(Boolean(unit().extractionBlockedByThreat)).toBe(distance < 3);
    expect(unit().channeling?.action).toBe(distance < 3 ? undefined : "Extract");
  });

  it("ignores an enemy behind a wall even on a discovered cell", () => {
    const { engine, unit } = setup({}, {
      walls: [0, 1, 2].map((y) => ({ p1: { x: 4, y }, p2: { x: 4, y: y + 1 } })),
    });
    engine.revealCells(["4,1"]);
    engine.update(16);
    expect(engine.getRawState().enemies).toHaveLength(1);
    expect(engine.getState(true).enemies).toHaveLength(0);
    expect(unit().extractionBlockedByThreat).toBeFalsy();
    expect(unit().channeling?.action).toBe("Extract");
  });

  it("ignores a kill before dead enemies are removed", () => {
    const { engine, unit } = setup();
    engine.setEnemies([{ ...camper(), hp: 0 }]);
    engine.update(16);
    expect(unit().channeling?.action).toBe("Extract");
    expect(unit().extractionBlockedByThreat).toBeFalsy();
  });

  it("clears the warning if the threat dies later in the same tick", () => {
    const { engine, unit } = setup();
    engine.update(16);
    expect(unit().extractionBlockedByThreat).toBe(true);
    // Mines detonate after soldiers have already decided whether to wait.
    engine.getRawState().mines = [{
      id: "mine", pos: camper().pos, damage: 1000, radius: 1, ownerId: unit().id,
    }];
    engine.update(16);
    expect(engine.getRawState().enemies).toHaveLength(0);
    expect(unit().extractionBlockedByThreat).toBeFalsy();
    engine.update(16);
    expect(unit().channeling?.action).toBe("Extract");
  });

  it("leaves VIP extraction exempt from the threat check", () => {
    // No room to flee, so the VIP stays on the exit.
    const { engine, unit } = setup(
      { pos: { x: 0.5, y: 0.5 }, archetypeId: "vip" },
      makeFloorMap(2, 1, { extraction: { x: 0, y: 0 }, spawnPoints: [] }),
    );
    engine.setEnemies([{ ...camper(), pos: { x: 1.5, y: 0.5 } }]);
    engine.update(16);
    expect(unit().channeling?.action).toBe("Extract");
    expect(unit().extractionBlockedByThreat).toBeFalsy();
  });

  it("does not warn with an outstanding objective or on a manual hold", () => {
    const { engine, unit } = setup({}, {
      objectives: [{ id: "disk", kind: "Recover", targetCell: { x: 6, y: 1 } }],
    });
    engine.update(16);
    expect(unit().channeling).toBeUndefined();
    expect(unit().extractionBlockedByThreat).toBeFalsy();
    engine.getRawState().objectives = [];
    engine.applyCommand({ type: CommandType.STOP, unitIds: [unit().id] });
    engine.update(16);
    expect(unit().extractionBlockedByThreat).toBeFalsy();
  });

  it("walks to the exit before starting a direct extraction under threat", () => {
    const { engine, unit } = setup({ pos: { x: 1.5, y: 1.5 } });
    engine.applyCommand({ type: CommandType.EXTRACT, unitIds: [unit().id] });
    engine.update(16);
    expect(unit().state).toBe(UnitState.Moving);
    expect(unit().extractionBlockedByThreat).toBeFalsy();
    engine.update(2000);
    expect(unit().pos).toEqual(onExit);
    expect(unit().channeling?.action).toBe("Extract");
    expect(unit().extractionBlockedByThreat).toBeFalsy();
  });
});
