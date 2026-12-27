import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import type { CommandLogEntry } from "@src/shared/types";
import { CommandType, EngineMode } from "@src/shared/types";
import { cellCenter } from "@src/shared/types/geometry";

const config = {
  squadConfig: {
    soldiers: [{ archetypeId: "assault" as const }],
    inventory: {},
  },
  agentControlEnabled: false,
};

function record() {
  const live = makeEngine({ ...config, sessionId: "recorded", debugSnapshots: true });
  live.update(320);
  const snapshot = live.getState(false, true).snapshots!.at(-1)!;
  return { live, snapshot };
}

describe("voidlock-2ilkl [A08]: seeking from a snapshot", () => {
  it("keeps the session and mode of the engine that seeks", () => {
    const { live, snapshot } = record();
    live.update(320);

    const seek = makeEngine({
      ...config,
      mode: EngineMode.Replay,
      sessionId: "replay",
      initialCommandLog: live.getState().commandLog,
      targetTick: live.getRawState().t,
      initialSnapshots: [snapshot],
    });

    expect(seek.getRawState().settings.sessionId).toBe("replay");
    expect(seek.getRawState().settings.mode).toBe(EngineMode.Replay);
  });

  it("replays an order given at the tick of the snapshot", () => {
    const { live, snapshot } = record();
    expect(snapshot.t).toBeGreaterThan(0);
    // The newest snapshot is older than the run; order a move at its tick
    const log: CommandLogEntry[] = [
      {
        tick: snapshot.t,
        command: {
          type: CommandType.MOVE_TO,
          unitIds: [live.getRawState().units[0].id],
          target: cellCenter({ x: 8, y: 8 }),
        },
      },
    ];

    const seek = makeEngine({
      ...config,
      mode: EngineMode.Replay,
      initialCommandLog: log,
      targetTick: snapshot.t + 320,
      initialSnapshots: [snapshot],
    });

    expect(seek.getRawState().units[0].activeCommand?.type).toBe(
      CommandType.MOVE_TO,
    );
  });
});
