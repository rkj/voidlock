# screens

UI screens for different game states.

## Files

All screens implement a standard interface including `show()` and `hide()` methods. The `hide()` method is critical for popping the screen's input context from the `InputDispatcher` stack to prevent input leaks.

- `CampaignScreen.ts`: Visualizes the Sector Map (DAG) for the campaign mode, rendering within the `CampaignShell` content area. Allows navigation between nodes and mission selection. Uses `NewCampaignWizard` for initial setup if no active campaign exists. Uses `ModalService` for campaign reset confirmations. Displays global meta-statistics (Total Kills, etc.) in a fixed footer. **Focus Restriction:** Keyboard navigation is restricted to only the current node and its direct accessible connections. **Visual Fidelity (voidlock-3x1vj, voidlock-22rox):** Implements specific accent colors for all node types: **Combat** (White), **Elite** (Orange/Warning), **Boss** (Red/Danger), **Shop** (Gold), and **Event** (Purple/Dark Orchid). Replaces low-fidelity emojis with crisp SVG icons for all mission nodes, and uses an atmospheric background (`bg_station` logical asset from manifest). All nodes and connections are rendered above the scanline effect (Z-Index 10 and 6 respectively) to bypass background grain and ensure maximum crispness. **Responsive Layout (voidlock-23de3):** Implements viewport-aware scaling by treating 800x600 as the reference resolution. Desktop/Tablet (>=768px) scales to fit the viewport; Mobile (<768px) supports horizontal scrolling with a minimum rank spacing of 160px and ensures nodes remain at least 44x44px for touch targets. Node icons are scaled to 28px, Boss nodes are physically larger (60x60px), and connection lines use smooth cubic Bezier curves to minimize visual clutter (implements `lineTo` fallback for headless/jsdom test environments). Implements a pulsing ship indicator (>=28px) for the current position and handles window resize events dynamically. **Bonus Loot:** Now renders bonus loot pips on the Sector Map for ALL difficulty levels when `bonusLootCount > 0`. **Regression Guard (voidlock-1gvpw):** Verified via E2E test that icons are rendered with non-zero dimensions and remain visible.
- `CampaignSummaryScreen.ts`: Displays the final results of a campaign (Victory or Defeat). Shows statistics (Kills, Missions, Scrap) and the final roster status. Handles campaign termination and returns to the Main Menu.
- `DebriefScreen.ts`: Post-mission after-action report. Features a 40/60 split-pane layout displaying mission statistics and squad results in the left pane, and an integrated mission replay with playback controls (Play/Pause, Speed Selector) in the right pane. Includes a 'Replay Mission' button for Custom Mode to restart with the same seed, and an 'Export Recording' button to download the replay JSON. **Optimization:** Summary panel layout (padding, font sizes) is adjusted to ensure it remains non-scrollable at 1024x768 resolution.
- `EngineeringScreen.ts`: Strategic screen for unlocking new unit archetypes and advanced equipment using persistent Intel. Implements Spec 8.1 with atmospheric background (`bg_station`), grain, and scanline effects.
- `EquipmentScreen.tsx`: Squad management and equipment selection UI. Features a unified `StatDisplay` system and separates Soldier Attributes (HP, Speed, Aim) from Weaponry Stats (Damage, Fire Rate, Range) for better clarity. Includes an enhanced Armory with compact item stats and detailed tooltips. Now excludes the 'Remove' button from keyboard navigation for improved accessibility. The legacy 'Confirm Squad' button has been replaced by auto-persistence and context-aware 'Back' or 'Launch Mission' footer buttons. Features a persistent **Recruit** button in the roster panel to allow reinforcements even when the squad is full (regression_tkzi). Now implements **Guided Prologue Flow** (ADR 0049), **Mission 2 Ready Room** flow, and **Mission 3 Squad Selection** flow by dynamically locking/unlocking the Armory and Squad Selection based on campaign progress. **Fix (voidlock-i374n):** Increased left panel width to 260px to ensure soldier cards are at least 200px wide. **Validation (voidlock-n4sd6):** Prevents launching a mission with an empty squad by disabling the "Launch Mission" button and providing visual feedback. **Performance (voidlock-15t9y.1):** Replaced legacy `JSON.parse(JSON.stringify())` deep cloning with native `structuredClone()` for better performance and consistency.
- `MainMenuScreen.ts`: Encapsulates the main menu logic, including keyboard navigation and focus management.
- `MissionSetupScreen.ts`: Encapsulates the mission setup/ready room logic, including map configuration, squad selection, and keyboard navigation.
- `SettingsScreen.ts`: Strategic screen for managing global game settings and resetting progress. Implements Spec 8.1 with atmospheric background (`bg_station`), grain, and scanline effects.
- `StatisticsScreen.ts`: Strategic screen for viewing global meta-statistics and service record. Implements Spec 8.1 with atmospheric background (`bg_station`), grain, and scanline effects.

## Subdirectories

- `campaign/`: Specialized campaign setup and management components.
- `tests/`: Tests for individual screens.

## Relevant Specs

Each screen has a corresponding spec file in `docs/spec/ui/`:

| Screen Class | Spec File |
|---|---|
| `MainMenuScreen` | [main-menu.md](../../../docs/spec/ui/main-menu.md) |
| `CampaignScreen` | [sector-map.md](../../../docs/spec/ui/sector-map.md) |
| `MissionSetupScreen` / `EquipmentScreen` | [mission-config.md](../../../docs/spec/ui/mission-config.md) |
| `DebriefScreen` | [debrief.md](../../../docs/spec/ui/debrief.md) |
| `StatisticsScreen` | [statistics.md](../../../docs/spec/ui/statistics.md) |

Cross-cutting specs: [style.md](../../../docs/spec/ui/style.md) (themes, typography, i18n), [input.md](../../../docs/spec/ui/input.md) (keyboard/mouse/touch, focus, a11y).

## Related ADRs

- [ADR 0008: Renderer & UI Separation](../../../docs/adr/0008-renderer-ui-separation.md)
