# src/renderer/ui/panels

Specialized UI panel classes extracted from `HUDManager.ts` to adhere to the Single Responsibility Principle (ADR 0052).

## Files

- `HUDPanels.ts`: Contains the main tactical HUD panels.
  - `MobileControlsPanel`: Shared panel for rendering mobile-specific speed controls and abort mission button. Extracted to reduce duplication between `DeploymentPanel` and `CommandMenuPanel` (voidlock-15t9y.2).
  - `DeploymentPanel`: Manages the manual and auto-fill deployment UI, including unit drag-and-drop feedback.
  - `CommandMenuPanel`: Coordinates with `MenuController` to render the tactical context menu.
  - `ObjectivesPanel`: Renders the mission objectives and extraction status, with hash-based stability to preserve scroll state.
  - `EnemyIntelPanel`: Displays grouped stats for visible enemies, featuring hash-based stability to prevent UI flicker.
  - `SoldierListPanel`: Manages the horizontal unit roster in the tactical HUD.
  - `GameOverPanel`: Renders the final mission summary and statistics upon victory or defeat.
