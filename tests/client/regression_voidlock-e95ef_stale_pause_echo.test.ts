/**
 * voidlock-e95ef: an update the worker sent before it saw a resume must not
 * pause the client again. Closing a message looked like the player's pause, and
 * the tutorial skipped its pause lesson.
 */
import { describe, it, expect, vi } from "vitest";
import { GameClient } from "@src/client/GameClient";

class MockWorker {
  onmessage: ((e: unknown) => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();
}
let worker: MockWorker;
vi.stubGlobal(
  "Worker",
  class extends MockWorker {
    constructor() {
      super();
      worker = this;
    }
  },
);

const update = (isPaused: boolean) => {
  const settings = {
    isPaused,
    timeScale: isPaused ? 0.1 : 1,
    targetTimeScale: 1,
    allowTacticalPause: true,
  };
  worker.onmessage!({ data: { type: "STATE_UPDATE", payload: { settings } } });
  return settings;
};

describe("voidlock-e95ef: a late update after a message closes", () => {
  it("does not undo the resume, and later updates count again", () => {
    const map = { width: 1, height: 1, cells: [] };
    const client = new GameClient((() => ({
      generate: () => map,
      load: () => map,
    })) as never);
    client.init({ seed: 1, map } as never);

    client.freezeForDialog();
    update(true);
    client.unfreezeAfterDialog();

    expect(update(true).isPaused).toBe(false);
    expect(client.getIsPaused()).toBe(false);

    update(false);
    update(true);
    expect(client.getIsPaused()).toBe(true);
  });
});
