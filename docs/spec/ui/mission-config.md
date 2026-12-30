# Mission Configuration Screen

## Guided Tutorial Flow (The Prologue)

See [Tutorial & Prologue Flow](../tutorial.md) for details on the guided progressive disclosure system.

## Layout & Accessibility

- **Scrollability**: The configuration area MUST have a vertical scrollbar if content exceeds the viewport height (especially when "Advanced Settings" are expanded). The "Initialize Expedition" or "Launch Mission" button MUST remain accessible.
- **Unification**: The "Visual Style & Theme" section within the configuration panel MUST be a simple status display or a link to the Global Settings. Redundant dropdowns/buttons that duplicate Global Settings MUST be removed to avoid confusion.

## Campaign Context Header

- **Location**: Below the "Mission Configuration" title.
- **Content**:
  - **Campaign Mode**: "Campaign: [Difficulty] | Mission [N] | Sector [N]"
  - **Custom Mode**: "Custom Simulation"

## Map Configuration

- Generator Type (Procedural, TreeShip, Static).
- Seed Input / Randomize.
- Map Size (Width/Height).
- Static Map Import (Text/File/ASCII).
- **Campaign depth** (custom missions only): Slider from **Sector 1** to **Sector 7**, default **Sector 1**. A help line below the slider lists the expansion enemies allowed at the chosen sector, built from `DIRECTOR_EXPANSION_ROSTER`, `EnemyIntroductionRules`, and localized enemy names (noting when the squad must carry a sentry for the Signal Leech). It sets only the Director's enemy-type introduction rank (`enemyRosterRank = sector - 1`); custom wave counts, opening points, map size, starting threat, and spawn points are unchanged. Older saved custom configurations default to Sector 1. Replays and resumed in-progress missions preserve the chosen sector.

## Global Settings Override (Optional)

- Small text or icon indicating current Visual Style/Theme (read-only or quick link to Settings).

## Game Options

- Fog of War, Debug Overlay, LOS Visualization toggles.

## Mission Placement Rules

- **Spawn Points:** The number of initial spawn points (vents/entry points for enemies) must be configurable (Range: 1 to 10) and **strictly adhered to** by the generator.
- **Strict Placement Rules:**
  - **Spawn Points:** Must ONLY be placed in rooms, never in corridors.
  - **Squad vs Enemy Spawns:** A room containing a squad spawn point MUST NOT contain an enemy spawn point, and vice-versa. They must be placed in mutually exclusive rooms.
  - **Objectives & Hive:** Must ONLY be placed in rooms, never in corridors.
  - **Corridors:** Must remain clear of all static mission entities to maintain the "frame" integrity.

## Squad Management & Loadout

- **Purpose**: Unified screen for selecting the squad, managing the roster, and equipping gear.
- **Access**: After "Mission Setup" or from "Campaign Hub".
- **Layout**:
  - **Left Panel (Active Squad)**: List of soldiers assigned to the current mission (Max 4).
    - **Selection**: Click to edit loadout.
    - **Remove**: Button to return soldier to Reserve Roster.
    - **Add**: "Empty Slot" buttons open the Reserve Roster picker.
  - **Center Panel (Inspector)**:
    - **Soldier Stats**: Unified component (Name, Status, Attributes).
    - **Paper Doll**: Slots for RH, LH, Body, Feet.
    - **Recruit/Revive**: If an empty slot is selected, show options to Recruit (Scrap) or Revive (Clone).
  - **Right Panel (Armory)**: Tabbed list of equipment.
- **Validation**:
  - "Launch Mission" button disabled if squad is empty.
  - "Dead" soldiers in roster cannot be equipped.

## Actions

- **Launch Mission**: Commits the current squad and equipment configuration and starts the mission immediately.
- **Back**: Returns to the previous screen (Sector Map or Mission Setup) without launching.

## Related Specs

- Deployment phase rules & constraints: [Mission Spec](../mission.md) Section 5
- Deployment phase UI & command menu: [Mission](mission.md)
