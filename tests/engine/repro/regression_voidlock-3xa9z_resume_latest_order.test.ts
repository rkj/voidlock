import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { CommandType, UnitState } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";

const squadConfig = {
  soldiers: [{ archetypeId: "assault" as const }],
  inventory: {},
};

describe("voidlock-3xa9z [A06]: resuming keeps the latest order", () => {
  it("keeps START_MISSION given before the first tick", () => {
    const config = { squadConfig, skipDeployment: false, agentControlEnabled: false };
    const live = makeEngine(config);
    live.applyCommand({ type: CommandType.START_MISSION });
    const log = live.getState().commandLog;

    const resumed = makeEngine({ ...config, initialCommandLog: log, targetTick: 0 });

    expect(resumed.getRawState().status).toBe("Playing");
  });

  it("applies an order given at the last recorded tick", () => {
    const config = { squadConfig, agentControlEnabled: false };
    const live = makeEngine(config);
    live.update(160);
    const id = live.getRawState().units[0].id;
    live.applyCommand({
      type: CommandType.MOVE_TO,
      unitIds: [id],
      target: cellCenter({ x: 8, y: 8 }),
    });
    const log = live.getState().commandLog;

    const resumed = makeEngine({
      ...config,
      initialCommandLog: log,
      targetTick: live.getRawState().t,
    });

    const unit = resumed.getRawState().units[0];
    expect(resumed.getRawState().t).toBe(160);
    expect(unit.activeCommand?.type).toBe(CommandType.MOVE_TO);
    expect(unit.state).toBe(UnitState.Moving);

    // and only once, however the mission goes on
    resumed.update(160);
    live.update(160);
    expect(resumed.getRawState().units[0].pos).toEqual(
      live.getRawState().units[0].pos,
    );
  });
});
