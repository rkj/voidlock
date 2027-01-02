# Mission Screen

The mission screen is the core gameplay view. It covers two phases: Deployment (placing soldiers) and Active (real-time combat). For game rules (objective types, success/failure), see [mission.md](../mission.md). For global input patterns, see [input.md](input.md).

______________________________________________________________________

## Deployment Phase

When a mission loads, the game starts in Deployment state. Time is paused.

### Layout

- **Top Bar**: "Deployment Phase" label. Speed slider, pause button, and threat meter are HIDDEN.
- **Left Panel**: Hidden or displays Mission Briefing (objective summary, map seed).
- **Center (Canvas)**: Renders the map. Squad Spawn Points highlighted in green.
- **Right Panel (Deployment Control)**:
  - **Squad List**: All assigned soldiers with status ("Deployed" / "Pending"). Draggable items.
  - **Start Mission** button: Enabled only when all soldiers are validly placed.

### Interaction

- **Drag & Drop**: Drag a soldier from the right panel onto a green spawn point.
- **Re-position**: Drag a deployed soldier from one tile to another.
- **Auto-Fill**: Double-click a soldier (or "Auto-Fill" button) to assign to next available spawn point.
- **Quick Start**: Clicking "Start Mission" without moving anyone accepts default random positions.

### Responsive

- **Desktop**: Three-panel layout as described.
- **Tablet**: Right panel may overlay the map as a slide-out drawer.
- **Mobile**: Squad list is a bottom sheet. Map fills viewport. Tap spawn point, then tap soldier to assign.

______________________________________________________________________

## Active Phase

### Layout

The UI is optimized for information density, utilizing full screen width.

- **Top Bar (40px fixed height)**:

  - **Time**: "Time: 12.4s"
  - **Threat Meter**: Visual bar. HIDDEN at mission start; appears after first hostile contact or advisor prompt.
  - **Speed Control**: Play/Pause button + Speed Slider (see below).
  - **Give Up** button (far right).

- **Soldier Bar (56px sub-header, full width)**:
  Horizontal strip displaying all soldiers. Each soldier card:

  - **Content**: HP bar, Name, Status indicator, Tactical Number (mission-only, based on deployment order).
  - When a visible, living enemy less than three cells away is the reason a soldier waits at extraction, the status line warns of the risk. Ordering **Extract** starts the timed action on arrival without an extra prompt. The normal status returns when the soldier stops waiting.
  - **Stats**: All stat labels (SPD, ACC, DMG, FR, ASP, Range) MUST be graphical icons, not text. Every icon has a `title` tooltip with the full stat name.
  - **Speed (SPD)**: Displays the raw `speed` stat (e.g., "25"), NOT derived tiles-per-second.
  - **Weapons**: RH (Ranged): Weapon Icon + Damage/FR/Range values. LH (Melee): Weapon Icon + Damage/ASP values.
  - **Reusable**: This stat component MUST be shared with Squad Selection and Equipment screens (without Tactical Number outside missions).

- **Command Panel (300px fixed width, right side)**:

  - Command menu (see below).
  - Enemy Intel: Grouped stats for visible enemies using the same icon+tooltip model.

- **Main Simulation Area (fills remaining space)**:

  - Flex container with the game canvas, centered.
  - Overlay numbers appear on canvas during target/unit selection.

### Responsive

- **Desktop**: Full three-column layout.
- **Tablet**: Command panel collapses to a slide-out drawer (triggered by button or swipe from right edge). Soldier bar may truncate to show selected soldier only, with horizontal scroll for others.
- **Mobile**: Soldier bar becomes a compact strip (selected soldier expanded, others as small avatars). Command panel is a bottom sheet. Canvas fills viewport.

______________________________________________________________________

## Speed Control

- **Slider Range**: 0.1x to 10.0x. Default 1.0x.
- **Active Pause (0.1x)**: Super-slow-motion for tactical planning. Toggled via `Spacebar`. Only available if "Allow Tactical Pause" is enabled for the difficulty.
- **Absolute Pause (0.0x)**: Complete halt. Used for ESC Pause Overlay, Modals, and Deployment phase.
- **Reactive Sync**: The slider, labels, and Play/Pause button MUST always reflect the actual engine speed state. Use reactive data binding — no manual DOM sync.
- **Prologue Restrictions**: Speed and Pause controls are HIDDEN for the first tutorial mission.

______________________________________________________________________

## Command Menu

The command menu is the mission-specific hierarchical input system. It lives in the Command Panel (right side). For global keyboard conventions (arrow nav, ESC-to-back), see [input.md](input.md).

### State Machine

| Current State | Input | Next State | Action |
| :--- | :--- | :--- | :--- |
| **Action Select** (Root) | `1` Orders | **Orders Select** | Show Order Submenu |
| | `2` Engage | **Mode Select** | Show Mode Submenu |
| | `3` Use Item | **Item Select** | Show Inventory List |
| | `4` Pickup | **Target Select** | Filter: Loot Items |
| | `5` Extract | **Unit Select** | Execute immediately after unit confirmation |
| **Orders Select** | `1` Move | **Target Select** | Filter: Rooms |
| | `2` Overwatch | **Target Select** | Filter: Intersections |
| | `3` Explore | **Unit Select** | Filter: All Units |
| | `4` Escort | **Target Select** | Filter: Friendly Units |
| | `5` Hold | **Unit Select** | Filter: All Units |
| | `Q` / `ESC` | **Action Select** | Back |
| **Item Select** | `1-9` | **Target Select** | Filter: Contextual |
| | `Q` / `ESC` | **Action Select** | Back |
| **Mode Select** | `1-2` | **Unit Select** | Set Pending Mode |
| | `Q` / `ESC` | **Action Select** | Back |
| **Target Select** | `1-9` / Click | **Unit Select** | Set Pending Target |
| | `Q` / `ESC` | *Previous State* | **Back to parent** (not always root) |
| **Unit Select** | `1-9` | **Action Select** | **EXECUTE COMMAND** |
| | `Q` / `ESC` | *Previous State* | Back to Target/Mode |

### Unit Selection Model

- There is **no** persistent "selected soldier" on the map.
- Commands always require explicit Unit Select confirmation as the final step.
- `EXTRACT` skips target selection entirely.

### Item Targeting Context

| Item Type | Target Filter |
|-----------|--------------|
| Grenades | Visible Enemies (disabled if none visible) |
| Medkits/Stimpacks | Friendly Units |
| Mines | Placement Points (Intersections/Exits) |
| Scanners | Friendly Units |

### Menu UX

- **Context Header**: Breadcrumb showing current path (e.g., "Orders > Move > Select Room").
- **Item Names**: MUST use `name` field ("Pulse Rifle", "Artifact Alpha"), NEVER internal IDs.
- **Unit Names**: Format `Name (Tactical Number)` (e.g., "Sgt. Apone (1)").
- **Mouse**: Clickable menu items. A "0. BACK" button in submenus for mouse-only users.
- **Queueing**: Hold `Shift` while issuing a command to **append** to queue. Default (no Shift) **replaces** queue.

### Input Summary

| Key | Action |
|-----|--------|
| `1-9` | Select menu option or target |
| `Q` / `ESC` | Back one level |
| `Shift` | Queue modifier |
| `Space` | Toggle Active Pause (during gameplay) |
| `~` | Toggle Debug Overlay |
| Mouse click | Select menu item or map target |

______________________________________________________________________

## Pause Overlay

Triggered by `ESC` during active gameplay.

- **Effect**: Absolute Pause (0.0x). Game halts completely.
- **Content**: Centered panel with:
  - **Resume** button (or press ESC again).
  - **Abort Mission** button (with confirmation modal).
- **Background**: Dimmed/blurred game canvas visible underneath.
- **Focus**: Trapped within the overlay (see [input.md](input.md)).
