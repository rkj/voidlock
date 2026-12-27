import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { createMockUnit } from "@tests/helpers/MockFactory";
import { CommandType } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";
import { asWorldPos } from "@src/shared/types/geometry";

// docs/spec/ai.md: IGNORE keeps the order under way.

function setup() {
  const engine = makeEngine({
    map: makeFloorMap(10, 3, { spawnPoints: [], extraction: { x: 9, y: 0 } }),
    agentControlEnabled: false,
  });
  engine.clearUnits();
  engine.clearEnemies();
  engine.addUnit(
    createMockUnit({ pos: { x: 0.5, y: 1.5 }, aiEnabled: true }),
  );
  return engine;
}

const unitIds = [asUnitId("mock-unit")];
const move = {
  type: CommandType.MOVE_TO as const,
  unitIds,
  target: asWorldPos({ x: 6.5, y: 1.5 }),
};
const ignore = {
  type: CommandType.SET_ENGAGEMENT as const,
  unitIds,
  mode: "IGNORE" as const,
};

describe("engagement policy", () => {
  it("changes without cancelling the order under way", () => {
    const engine = setup();
    engine.applyCommand(move);
    engine.update(100);
    engine.applyCommand(ignore);
    expect(engine.getState().units[0].activeCommand?.type).toBe(
      CommandType.MOVE_TO,
    );
    for (let i = 0; i < 120; i++) engine.update(100);
    const unit = engine.getState().units[0];
    expect(Math.floor(unit.pos.x)).toBe(6);
    // The order's end still hands the soldier back to the AI
    expect(unit.aiEnabled).not.toBe(false);
  });
});
