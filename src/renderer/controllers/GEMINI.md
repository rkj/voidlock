# src/renderer/controllers

This directory contains decoupled logic managers for the tactical UI, following ADR 0017.

## Components

- `TutorialManager.ts`: Orchestrates the guided prologue flow (Mission 1) and subsequent tutorial steps for Mission 2 and 3. Implements the always-visible HUD and highlight system for the redesigned prologue (ADR 0057) using a sequential step engine (state machine) with directed directives and input gating. Verified via comprehensive regression suite in `tests/renderer/controllers/TutorialRedesign.test.ts` and `tests/e2e/TutorialRedesign.test.ts`.
- `MenuStateMachine.ts`: Manages the stack of menu states (`ACTION_SELECT`, `TARGET_SELECT`, etc.) and handles transitions between them.
- `SelectionManager.ts`: Tracks the current selection context, including pending actions, targets, modes, and shift-key state.
- `RoomDiscoveryManager.ts`: Encapsulates the logic for tracking discovered rooms and maintaining a stable discovery order for menu keys.
- `TargetOverlayGenerator.ts`: Handles the generation of tactical map overlays for target selection (e.g., Rooms, Items, Units, Intersections). Now correctly allows selecting loot items in discovered but not currently visible cells for the Pickup command.
- `ReplayController.ts`: Manages the lifecycle and playback logic for mission replays on the Debrief Screen, including integration with the `GameClient` and rendering to a dedicated canvas. Features seek throttling to prevent engine worker flooding during rapid scrubbing.
- `CommandBuilder.ts`: A static utility for constructing `Command` objects from the current selection context.

## Relevant Specs

- [Mission screen](../../../docs/spec/ui/mission.md) — command menu state machine, HUD layout, speed control
- [Controls & input](../../../docs/spec/ui/input.md) — global keyboard/mouse/touch patterns
- [Tutorial](../../../docs/spec/tutorial.md) — prologue step sequence, gating rules

## Architecture

These managers are used as delegates by the `MenuController`, which acts as a facade for the tactical UI. This decoupling allows for easier unit testing of UI logic without requiring a full DOM or Canvas environment.
