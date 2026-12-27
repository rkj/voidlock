import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeCorridorMap } from "@tests/helpers/MapFactory";
import { CommandType, type Door } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";

function corridorWithDoor(state: Door["state"], openDuration: number) {
  const engine = makeEngine({
    map: makeCorridorMap(6, {
      squadSpawn: { x: 0, y: 0 },
      doors: [
        {
          id: "door-1",
          segment: [
            { x: 2, y: 0 },
            { x: 3, y: 0 },
          ],
          orientation: "Vertical",
          state,
          hp: 100,
          maxHp: 100,
          openDuration,
        },
      ],
    }),
    squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    agentControlEnabled: false,
  });
  const unitId = engine.getRawState().units[0].id;
  engine.applyCommand({
    type: CommandType.MOVE_TO,
    unitIds: [unitId],
    target: cellCenter({ x: 5, y: 0 }),
  });
  engine.update(15000);
  return engine.getRawState().units[0];
}

describe("voidlock-e9ucu [A30]: door traversal rules", () => {
  it("lets a soldier path to and unlock a locked door", () => {
    expect(Math.floor(corridorWithDoor("Locked", 1).pos.x)).toBe(5);
  });

  it("opens a door with no open duration", () => {
    expect(Math.floor(corridorWithDoor("Closed", 0).pos.x)).toBe(5);
  });
});
