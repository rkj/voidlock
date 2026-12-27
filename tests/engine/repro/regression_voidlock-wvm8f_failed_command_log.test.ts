import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import type { Command } from "@src/shared/types";
import { CommandType } from "@src/shared/types";

describe("voidlock-wvm8f [A02]: a command that throws", () => {
  it("is not recorded, so it cannot break a later resume", () => {
    const engine = makeEngine({
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    });
    const recorded = engine.getState().commandLog!.length;
    const broken = {
      type: CommandType.MOVE_TO,
      unitIds: null,
    } as unknown as Command;

    expect(() => engine.applyCommand(broken)).toThrow();

    expect(engine.getState().commandLog).toHaveLength(recorded);
  });
});
