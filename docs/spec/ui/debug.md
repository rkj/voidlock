# Debug Affordances (Non-Negotiable for Balancing)

**Toggle:** `~` (Tilde/Backquote) or "Debug Overlay" checkbox in Mission Setup.

When enabled, the game displays additional diagnostic information:

- **Map Visualization**:
  - Grid coordinates overlaid on all cells.
  - **Full Visibility**: Bypasses Fog of War/Shroud visually to show the entire map and all entities.
  - **Generator Info**: Display the Generator Type and Seed used for the current map (e.g., "TreeShipGenerator (785411)").
  - **Entity Visibility**: MUST render all hidden entities, including **Items/Loot**, Enemies, and Objectives, even if they are in the fog or undiscovered.
- **LOS Diagnostics**:
  - Raycast lines showing individual visibility checks from units to visible cells.
- **HUD (Right Panel)**:
  - A **"Copy World State"** button appears.
  - Objective coordinates (`at (x,y)`) become visible in the objectives list.

## World State Export

Clicking "Copy World State" captures a comprehensive snapshot of the session.

- **Format:** JSON

- **Contents**:

  - `replayData`: Seed, Map Definition, Squad Config, and the full Command History.
  - `currentState`: The full `GameState` object from the engine.
  - `mapGenerator`: The name of the generator algorithm used (e.g., "TreeShipGenerator").
  - `version`: Engine/Protocol version.
  - `timestamp`: System time of export.

- **Destination:** System Clipboard (primary) and Console (fallback).

  - **Constraint:** Must check for `navigator.clipboard` availability. If unavailable (e.g., non-secure context), strictly fallback to `console.log` and alert the user.

- **Usage:** This JSON can be attached to bug reports or used with "Load Replay" to reproduce exact states.

## Legacy Requirements

- Navmesh/path display
- Spawn intensity heatmaps
- Deterministic replay import/export (ReplayData)
