import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import type { Command, CommandLogEntry } from "@src/shared/types";
import { CommandType } from "@src/shared/types";

// With no soldiers the mission would be over before the command
const squadConfig = {
  soldiers: [{ archetypeId: "assault" as const }],
  inventory: {},
};

describe("voidlock-gp668 [A07]: a bad recorded command", () => {
  // Without the fix the constructor never returns here, so run under `timeout`
  it("ends the catch-up when a log entry cannot be read", () => {
    const stop = { type: CommandType.STOP, unitIds: [] } as Command;

    const engine = makeEngine({
      squadConfig,
      initialCommandLog: [
        null as unknown as CommandLogEntry,
        { tick: 32, command: stop },
      ],
      targetTick: 1600,
    });

    expect(engine.getRawState().status).toBe("Error");
  });

  it("stops the catch-up where a command throws", () => {
    const broken = {
      type: CommandType.MOVE_TO,
      unitIds: null,
    } as unknown as Command;

    const engine = makeEngine({
      squadConfig,
      initialCommandLog: [{ tick: 32, command: broken }],
      targetTick: 1600,
    });

    expect(engine.getRawState().status).toBe("Error");
    expect(engine.getRawState().t).toBeLessThan(100);
  });
});
