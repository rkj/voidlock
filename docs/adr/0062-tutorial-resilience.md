# ADR 0062: Tutorial Resilience — Robustness through Validation and Recovery

## Status

Proposed

## Context

Voidlock's tutorial (the Prologue) is a scripted sequence of steps designed to teach core mechanics. As of ADR 0058, it follows an "Observe then Command" model. However, the implementation is a fragile linear state machine. If the game state diverges from the expected path—due to engine bugs, unexpected player behavior, or race conditions—the tutorial often becomes "stuck," with no way for the player to progress or for the system to recover.

Specific failure modes identified:
1.  **Early Completion**: The player performs an action (e.g., picking up an objective) before the tutorial has officially entered the step that teaches it.
2.  **Impossible Conditions**: A step requires an action that is no longer possible (e.g., "Wait for unit to open a door" but all doors are already open).
3.  **Passive Stalling**: A passive step (e.g., "Observe unit moving") fails to trigger because the unit's AI chose a path that didn't meet the specific completion criteria (moving 2+ cells).
4.  **Soft-locks**: The player is stuck in a state where they can't issue the one gated command allowed by the current step because of some UI or engine mismatch.

## Decision

We will implement a resilient tutorial engine that prioritizes **progression over precision**. The tutorial should "fail forward" whenever possible.

### 1. Pre-condition Validation (Auto-Skip)

Before entering any step, the `TutorialManager` will evaluate the step's completion `condition`. If the condition is already met, the step is immediately marked as completed, and the engine moves to the next step.

-   **Benefit**: Handles "Early Completion" and "Impossible Conditions" gracefully.
-   **Implementation**: A recursive check during `advanceStep` or `startPrologue`.

### 2. Global Condition Monitoring (Omni-Completion)

Instead of only checking the `condition` of the *current* step, the `TutorialManager` will periodically scan *all future steps* in the current era. If any future step's condition is met, the tutorial will jump to the step immediately following the last completed condition.

-   **Constraint**: Jumps only happen forward, never backward.
-   **Exception**: Steps marked with `skipForbidden: true` (e.g., critical narrative briefings) must still be shown.

### 3. Recovery Timeouts

Passive steps (those with no `inputGate`) will support an optional `timeoutMs` property.

-   **Behavior**: If the step's `condition` is not met within `timeoutMs` of entering the step, the tutorial will log a warning and advance to the next step anyway.
-   **Use Case**: Observation phases, UI tours, and door openings.

### 4. Graceful Degradation & State Integrity

The `TutorialManager` will implement a `validateIntegrity(state: GameState)` check.

-   **Integrity Failure**: If the mission status is `Lost` or all units are `Dead`, the tutorial enters a `Failed` state.
-   **Recovery**: Instead of just showing the standard Debrief, the tutorial shows a specialized "Mission Failed" advisor message with a "Restart Tutorial" button that restarts the Prologue with the same seed.

### 5. API Extensions

The `TutorialStep` interface will be extended:

```typescript
export interface TutorialStep {
  // ... existing fields ...
  
  /**
   * Maximum time to wait for this step to complete. 
   * Primarily for passive/observation steps.
   */
  timeoutMs?: number;

  /**
   * If true, this step MUST be shown even if its condition is already met
   * (e.g. for critical lore or instructions).
   */
  forceDisplay?: boolean;

  /**
   * Optional check to see if the step is even possible.
   * If it returns false, the step is skipped.
   */
  isPossible?: (state: GameState, manager: TutorialManager) => boolean;
}
```

## Consequences

### Positive
-   **Zero Soft-locks**: Players can no longer get stuck in the Prologue due to state mismatches.
-   **Respects Player Competence**: Experienced players who perform actions ahead of the tutorial aren't forced to repeat them or wait for slow triggers.
-   **Robustness to Engine Changes**: Minor changes in how AI moves or doors open won't break the tutorial flow.

### Negative
-   **Step Skipping**: Some narrative text or highlights might be seen briefly or skipped entirely if the player moves very fast.
-   **Complexity**: The `TutorialManager` logic becomes more complex (recursion, timers, global state scanning).

### Verification
-   **Automated Tests**: New regression tests in `tests/renderer/controllers/TutorialResilience.test.ts` simulating early completion and timeouts.
-   **Manual Audit**: Test the "Proplayer" path (doing everything before asked) and the "Idle" path (doing nothing and waiting for timeouts).

## References
-   ADR 0058: Tutorial Redesign - Observe Then Command
-   docs/spec/tutorial.md
