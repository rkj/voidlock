# ADR 0062: Tutorial Resilience — Step Recovery, State Validation, and Timeout Escalation

## Status

Proposed

## Context

### Observed Failures

The prologue tutorial (ADR 0058) is a 10-step state machine driven by polling `GameState` conditions each tick. In practice, several steps can become permanently stuck or silently skip:

- **Pickup step stuck (voidlock-tut01)**: The Recover objective has id `"obj-1"` from the map generator, but `InteractionBehavior` only recognizes `"prologue-disk"` or `"artifact"` as needing the `Pickup` channeling action. The objective gets `Collect`ed instead, which marks it `Completed` without setting `carriedObjectiveId`. The tutorial condition checks `carriedObjectiveId` and never sees it, so the step is permanently stuck.

- **Engagement steps can auto-skip**: `checkEngagementIgnore` returns true if *any* unit already has `engagementPolicy === "IGNORE"`. The AI's `SafetyBehavior` can autonomously set this before the step is entered, causing the step to complete before the player acts.

- **Pause step can auto-complete**: `checkPauseToggled` reads instantaneous `isPaused` state with no memory of the player having performed the action. If the game happens to be paused when the step is entered (e.g., from a prior blocking dialog freeze), the step skips.

- **Blocking message deadlock**: If the advisor overlay DOM is removed (screen transition, navigation) while a blocking message is active, the dismiss callback never fires. `isBlockingMessageActive` stays `true` forever, and no further step progression or blocking messages can occur.

- **Page reload drops transient state**: `initialPositions`, `hasMoved`, `uiTourStartTick`, and `lastRescueCount` are not persisted. A reload mid-tutorial re-executes `onEnter`, re-shows blocking messages, and resets timers.

### Root Cause

The tutorial step machine has no recovery mechanisms. Each step assumes its precondition holds and its completion condition will eventually become true. There are no timeouts, no fallback conditions, no skip valves, and no consistency checks between the tutorial state and the game state. A single broken assumption permanently bricks the tutorial.

### Scope

This ADR addresses only the prologue tutorial resilience. Mission 2/3 tutorial events (`triggerEvent`) are simpler (single blocking messages with no step sequencing) and are not affected.

## Decision

### 1. Dual-Track Completion Conditions

Every step gets a **primary condition** (the intended player action) and a **fallback condition** (observable game state that proves the step's intent was satisfied, even if not by the expected mechanism).

| Step | Primary (current) | Fallback (new) |
|------|-------------------|----------------|
| observe | Unit moved 2+ cells | `state.t > entryTick + 200` (10s elapsed) |
| ui_tour | 100 ticks elapsed | *(keep as-is — already time-based)* |
| pause | `isPaused === true` | Player pressed Space/clicked Pause since step entry (event-based latch) |
| doors | Any door Open/Destroyed | `state.t > entryTick + 300` (15s — door will open eventually via AI) |
| combat | Enemy took damage | `state.stats.aliensKilled > 0` (enemy already dead) |
| engagement_ignore | Any unit has IGNORE policy | Player issued SET_ENGAGEMENT command since step entry (command latch) |
| engagement_engage | Any unit has ENGAGE policy AND enemy died | `state.stats.aliensKilled > 0` AND unit default policy is ENGAGE |
| move | Unit within 1.5 cells of objective | Objective cell is in `discoveredCells` AND any unit is in the objective room |
| pickup | `carriedObjectiveId` set | Objective state is `"Completed"` (collected via Collect action) |
| extract | `status === "Won"` | *(no fallback needed — terminal condition)* |

The pickup fallback directly fixes voidlock-tut01: even when `carriedObjectiveId` is never set (because the engine used `Collect` instead of `Pickup`), the objective's state changing to `"Completed"` advances the step.

### 2. Step Entry Epoch

Each step records an `entryTick` and `entryTimestamp` when entered. Conditions that need "since this step started" semantics (pause latch, engagement command latch) use these to distinguish pre-existing state from player-caused state.

```typescript
interface StepEpoch {
  entryTick: number;
  entryTimestamp: number;  // Date.now()
}
```

This prevents auto-skip when a condition is already satisfied at step entry. For backward compatibility, the epoch is persisted in localStorage alongside `currentStepIndex`.

### 3. Timeout Escalation

If a step has not completed within a generous timeout (measured in game ticks since `entryTick`), the tutorial escalates:

1. **Re-show directive** (1× at 50% timeout): Re-render the directive bar with a subtle flash, in case the player missed it.
2. **Force-advance** (at 100% timeout): Log a warning, mark the step as timed-out, and advance to the next step.

Default timeouts per step type:
- Passive steps (observe, doors, combat): 600 ticks (30s)
- Active steps (engagement, move, pickup, extract): 1200 ticks (60s)

Timeouts only count while the game is unpaused and no blocking message is active. This prevents penalizing players who pause to read.

Force-advance is a last resort. The dual-track fallback conditions should catch most stuck states before the timeout fires.

### 4. Blocking Message Safety

**Problem**: If the advisor overlay DOM is destroyed while a blocking message is showing, the dismiss callback never fires and the tutorial deadlocks.

**Fix**: Add a `clearBlockingState()` method that unconditionally resets `isBlockingMessageActive = false`. Call it:
- On `enterStep` (before setting the new blocking flag) — ensures no stale flag from a prior step.
- On `onScreenShow` — a screen transition means any prior dialog is gone.
- On `enable()` / resume from localStorage — no blocking dialog can survive a page reload.

Additionally, `AdvisorOverlay.showMessage` should set a `messageTimestamp`. If `isShowingBlockingMessage` has been `true` for more than 60 seconds *and* the dismiss button is not in the DOM, force-dismiss.

### 5. Command Latch for Active Steps

For steps where the player must issue a specific command (engagement, pickup, extract), add a `commandLatch` field to the step definition:

```typescript
commandLatch?: {
  commandType: string;    // e.g. "SET_ENGAGEMENT"
  since: "stepEntry";     // only counts commands after step entry
};
```

`TutorialManager` subscribes to command events (or is notified by `MenuController` when a command is executed). When a matching command is seen after `entryTick`, the latch is set. The primary condition then checks both the game state AND the latch.

This prevents auto-skip from pre-existing state while ensuring the player actually performed the instructed action.

### 6. Persist Step Epoch in localStorage

Extend the saved tutorial state:

```typescript
interface TutorialSaveState {
  completedSteps: string[];
  currentStepIndex: number;
  entryTick: number;       // NEW
  entryTimestamp: number;   // NEW
}
```

On reload, `enterStep` uses the persisted epoch instead of resetting it. This prevents timer resets and double `onEnter` execution. The `onEnter` callback should be idempotent or guarded by a `hasEnteredThisSession` flag.

## Alternatives Considered

### Skip button visible to the player

A "Skip Tutorial" button would solve all stuck-state issues immediately. Rejected because: (1) players who need the tutorial most are most likely to skip it, (2) it undermines the tutorial's purpose, (3) the underlying bugs should be fixed rather than papered over. The timeout escalation provides an invisible safety net without encouraging opt-out.

### Checkpoint-based restart (restart from last completed step)

Instead of force-advancing on timeout, restart the current step from scratch. Rejected because: (1) restarting a step in a live game is complex (need to undo game state changes), (2) the step condition being unsatisfiable means restarting won't help, (3) force-advance is simpler and still teaches the player something.

### Per-step micro-state machine (sub-steps with individual conditions)

Replace each step with a mini state machine tracking sub-actions (e.g., "pressed 2", "selected Ignore", "selected unit"). Rejected as over-engineering: the hierarchical menu already provides visual feedback for sub-steps via `dynamicHighlight`. The tutorial only needs to know "did the step's goal get achieved?", not "did the player follow the exact prescribed input sequence."

## Consequences

### Positive

- No tutorial step can be permanently stuck — timeout escalation guarantees forward progress.
- Dual-track conditions fix the pickup bug (voidlock-tut01) and similar condition/engine mismatches.
- Step epoch prevents auto-skip from pre-existing game state.
- Blocking message safety prevents deadlock from DOM removal.
- Command latch ensures the player actually performed the instructed action before advancing.

### Negative

- Timeout-based force-advance means a confused player may be pushed past a step they haven't understood. Mitigated by the generous timeout (60s for active steps) and directive re-flash at 50%.
- Step epoch adds ~3 fields to localStorage state. Negligible storage impact.
- Command latch requires `TutorialManager` to observe command execution, adding a coupling point with `MenuController`.

### Migration

- `TutorialManager.ts`: Add `StepEpoch`, fallback conditions, timeout logic, command latch, `clearBlockingState()`.
- `AdvisorOverlay.ts`: Add staleness check for blocking messages.
- No engine changes required — all fixes are renderer-side.
- Existing regression test (`regression_prologue_pickup_stuck.test.ts`) validates the pickup fallback.

## References

- ADR 0058: Tutorial Redesign — Observe Then Command (step sequence design, supersedes ADR 0057)
- ADR 0057: Tutorial Redesign (infrastructure: highlights, input gating, step engine)
- voidlock-tut01: Tutorial pickup step stuck (the motivating bug)
- US_011: First Contact user story (expected tutorial flow)
- `src/renderer/controllers/TutorialManager.ts` (implementation)
- `src/renderer/ui/AdvisorOverlay.ts` (blocking message handling)
