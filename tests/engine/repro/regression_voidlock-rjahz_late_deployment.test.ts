import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { CommandType } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";

describe("voidlock-rjahz [A26]: deployment commands end with deployment", () => {
  it("ignores DEPLOY_UNIT and UNDEPLOY_UNIT while the mission is playing", () => {
    const engine = makeEngine({
      map: makeFloorMap(10, 10, {
        spawnPoints: [],
        squadSpawns: [
          { x: 0, y: 0 },
          { x: 5, y: 5 },
        ],
      }),
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
      agentControlEnabled: false,
    });
    const before = engine.getRawState().units[0];
    const other = cellCenter(
      Math.floor(before.pos.x) === 0 ? { x: 5, y: 5 } : { x: 0, y: 0 },
    );
    expect(engine.getRawState().status).toBe("Playing");

    engine.applyCommand({
      type: CommandType.DEPLOY_UNIT,
      unitId: before.id,
      target: other,
    });
    expect(engine.getRawState().units[0].pos).toEqual(before.pos);

    engine.applyCommand({
      type: CommandType.UNDEPLOY_UNIT,
      unitId: before.id,
    });
    expect(engine.getRawState().units[0].isDeployed).not.toBe(false);
  });
});
