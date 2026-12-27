# User Interface Specification

For organization principles and quality standards, see [docs/SPEC.md](../../SPEC.md).

______________________________________________________________________

## File Index

### Cross-Cutting

| Topic | File | Summary |
|-------|------|---------|
| Visual Style | [style.md](style.md) | Typography, casing, scrollbars, i18n, themes, transitions, CRT effects, modals, resilience |
| Input Model | [input.md](input.md) | Keyboard-first, mouse, touch, focus management, accessibility, responsive breakpoints |
| Canvas Rendering | [rendering.md](rendering.md) | Layer stacking, fog of war, asset scale, LOS/LOF visual constraints |
| Debug Overlay | [debug.md](debug.md) | Debug affordances, world state export |

### Per-Screen

| Screen | File | Summary |
|--------|------|---------|
| Main Menu | [main-menu.md](main-menu.md) | Splash animation, buttons, layout |
| Sector Map | [sector-map.md](sector-map.md) | Map visualization, campaign setup, difficulty selection |
| Mission Config | [mission-config.md](mission-config.md) | Map options, squad loadout, placement rules |
| Mission | [mission.md](mission.md) | Deployment, HUD, speed control, command menu, pause overlay |
| Debrief | [debrief.md](debrief.md) | Post-mission summary, replay viewport |
| Statistics | [statistics.md](statistics.md) | Service Record (lifetime stats) |

______________________________________________________________________

## Screen Flow

The application is divided into distinct screens. Navigation forms a state machine:

```
Main Menu
 ├── Campaign Setup (difficulty, duration, theme)
 │    └── Sector Map (campaign shell)
 │         ├── Ready Room / Equipment
 │         ├── Mission Config → Mission → Debrief → back to Sector Map
 │         ├── Service Record
 │         └── Settings
 ├── Custom Mission Setup → Mission Config → Mission → Debrief → back to Menu
 ├── Statistics (Service Record)
 ├── Engineering (Meta-Progression)
 └── Settings
```

### Going Back

- One Back action serves the on-screen Back control, Escape, Q and the browser's Back button. It returns to the screen the player came from, with the campaign shell and selected tab that screen had.
- Each key press goes back one level; the repeats of a held key are ignored.
- Anything on top of a screen (dialog, keyboard help, side drawer) is closed first, and each of these has both a keyboard and a pointer exit. A blocking advisor message is answered with its button, Enter or Space.
- A mission, its debrief and a finished campaign are never re-entered. Back in a mission asks for confirmation before aborting; Back on the debrief does what its Return button does.
- Leaving a shop for the sector map, by any route, uses the shop up.
- Reloading the page restores the current screen, or shows the main menu when the data it needs is gone.

______________________________________________________________________

## Shared Components

These components are reused across multiple screens to ensure visual consistency.

### Soldier Inspector (Loadout UI)

- **Used in**: Equipment Screen (Ready Room).
- **Layout**: Left (Soldier Stats) | Center (Paper Doll: RH, LH, Body, Feet) | Right (Armory/Store or Recruitment).
- **Behavior**:
  - Changes write back to `CampaignManager` immediately.
  - Armory selection triggers "Pay-to-Equip" (deducting Scrap).
  - Displays prices, stats, and "Owned/Equipped" indicators.

### Soldier Stat Card

- **Used in**: Mission HUD (soldier bar), Squad Selection, Equipment Screen.
- **Content**: HP bar, Name, Status, stat icons with tooltips.
- **Rule**: Tactical Number appears ONLY during active missions.
- **See**: [mission.md](mission.md) for full spec.

### Global Resource Header

- **Used in**: Sector Map, Equipment Screen (Ready Room).
- **Content**: Scrap (green), Intel (blue).
- **Style**: Floating overlay top-right or integrated into top bar.
- **See**: [sector-map.md](sector-map.md) Section 8.6.

______________________________________________________________________

## Campaign Shell Architecture

All campaign-related screens (Sector Map, Ready Room, Engineering, Stats) MUST share a common parent layout to ensure consistency and prevent layout shifts.

- **Top Bar (Persistent)**:
  - **Left**: Mode Label (e.g., "Campaign Mode", "Service Record").
  - **Center**: Tab-like navigation buttons — [Sector Map], [Ready Room], [Service Record], [Settings].
  - **Right**: Persistent Scrap + Intel display (Campaign only).
  - **Far Right**: Main Menu button.
- **Content Area**: The active screen renders here. Transitions animate within this area only.
- **Benefits**: Consistent navigation anchor, no overlap bugs, no "Back button cut-off" visual glitches.
