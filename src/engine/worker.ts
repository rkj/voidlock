import { CoreEngine } from "./CoreEngine";
import type { WorkerMessage, MainMessage} from "@src/shared/types";
import { EngineMode } from "@src/shared/types";

let engine: CoreEngine | null = null;
let loopId: ReturnType<typeof setInterval> | null = null;

const TICK_RATE = 16; // Fixed 16ms (~60Hz) for smooth state updates

function handleInit(msg: WorkerMessage & { type: "INIT" }): void {
  if (loopId) clearInterval(loopId);
  engine = new CoreEngine(msg.payload);
  // Start loop
  let lastSnapshotCount = 0;
  loopId = setInterval(() => {
    if (!engine) return;

    // Use authoritative timeScale from engine settings (ADR 0048)
    const effectiveTimeScale = engine.getEffectiveTimeScale();
    const scaledDt = TICK_RATE * effectiveTimeScale;

    engine.update(scaledDt);

    const includeSnapshots = engine.getDebugSnapshots();
    const state = engine.getState(true, includeSnapshots);

    // Optimization: only send full snapshots array if it changed
    if (includeSnapshots && state.snapshots) {
      if (state.snapshots.length === lastSnapshotCount) {
        delete state.snapshots;
      } else {
        lastSnapshotCount = state.snapshots.length;
      }
    }

    const updateMsg: MainMessage = {
      type: "STATE_UPDATE",
      payload: state,
    };
    self.postMessage(updateMsg);

    // Stop loop if mission ended and NOT in Replay mode
    if (
      state.status !== "Playing" &&
      state.status !== "Deployment" &&
      state.settings.mode !== EngineMode.Replay
    ) {
      if (loopId) {
        clearInterval(loopId);
        loopId = null;
      }
    }
  }, TICK_RATE);
}

function handleStop(): void {
  if (loopId) {
    clearInterval(loopId);
    loopId = null;
  }
  engine = null;
}

function handleQueryState(): void {
  if (!engine) return;
  const includeSnapshots = engine.getState(false).settings.debugSnapshots;
  const updateMsg: MainMessage = {
    type: "STATE_UPDATE",
    payload: engine.getState(true, includeSnapshots),
  };
  self.postMessage(updateMsg);
}

self.onmessage = (e: MessageEvent<WorkerMessage>) => {
  const msg = e.data;

  switch (msg.type) {
    case "INIT":
      handleInit(msg);
      break;
    case "STOP":
      handleStop();
      break;
    case "SET_TARGET_TIME_SCALE":
      if (engine) engine.setTargetTimeScale(msg.payload);
      break;
    case "SET_PAUSED":
      if (engine) engine.setPaused(msg.payload);
      break;
    case "COMMAND":
      if (engine) engine.applyCommand(msg.payload);
      break;
    case "QUERY_STATE":
      handleQueryState();
      break;
  }
};
