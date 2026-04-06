# Sector Map & Campaign Setup

## 8.1.1 Sector Map (Campaign Screen)

- **Responsive Layout**:

  - The sector map MUST fill the available viewport and scale with the screen size. At no resolution should the map be a fixed-pixel postage stamp in a corner.
  - **Desktop** (>=1024px): The DAG fills the content area with comfortable spacing between nodes. Connection lines should be clearly separated.
  - **Tablet** (768-1023px): Nodes may be slightly smaller but must remain tappable (>=44px). The map may require horizontal scrolling if the campaign is long.
  - **Mobile** (\<768px): The map MUST be horizontally scrollable. Nodes MUST remain at least 44x44px for touch targets. Consider a vertical/rotated layout if the horizontal DAG becomes too cramped.
  - **Scaling**: Node positions from the generator should be treated as relative (0-1 range) and scaled to the viewport, NOT used as absolute pixel coordinates. Alternatively, the map container should use CSS `transform: scale()` to fit the content to the viewport.

- **Map Visualization**:

  - **Atmospheric Background**: The map MUST use a high-quality, thematic background image (e.g., `station.webp`) at fixed position behind the nodes. A semi-transparent dark overlay (>=50% opacity) MUST separate the background from the node layer to ensure readability.
  - **Connection Lines**:
    - MUST be high-contrast **pure white** (`#FFFFFF`) or high-brightness secondary color.
    - MUST use smooth **Bezier curves** (quadratic or cubic), NOT straight line segments. Straight lines create visual clutter when multiple paths converge between ranks.
    - Active paths (cleared -> accessible): solid, 2.5px width.
    - Traversed paths (cleared -> cleared): solid, 2px, primary color.
    - Locked/future paths: dashed `[6, 4]`, 1.5px, dimmed gray.
    - Lines MUST NOT cross. The generator topology and lane assignment must prevent this.
  - **Tactical Icons**: All mission icons MUST be rendered as crisp, high-fidelity SVG icons. Emojis are FORBIDDEN. Icon sizes should be at least **28px** within the node, scaling with node size.
    - **Combat**: Crossed swords or a target reticle -- NOT a lightning bolt.
    - **Elite**: Skull icon (as specified in US_004).
    - **Boss**: Unique, larger icon (e.g., crown or horned skull). Boss node SHOULD be physically larger than regular nodes (>=60x60px).
    - **Shop**: Shopping bag or crate icon.
    - **Event**: Question mark in circle.
  - **Node Type Differentiation**: Nodes MUST be visually distinguishable at a glance, not just by icon shape. Use distinct **border or accent colors** per type:
    - Combat: default/white
    - Elite: orange or red
    - Boss: red or gold, with thicker border
    - Shop: gold or yellow
    - Event: purple or cyan
  - **Visual Effects**: Layered scanline and grain effects MUST be applied on top of the background image to enhance the tactical terminal aesthetic. These effects MUST NOT reduce node/line readability.
  - **Bonus Loot Indicators**: Nodes with bonus loot (scrap crates) MUST display small pip icons below the node on ALL difficulty levels, not just Tutorial/Clone. These help players make informed routing decisions.
  - **Status Indicators**:
    - **Current Position**: A bright, glowing indicator (e.g., ship icon or pulsing marker, >=28px) MUST clearly mark the squad's current location. It should have a subtle pulse/glow animation.
    - **Accessibility**: Nodes reachable from the current position MUST be visually distinct (e.g., glowing or solid border) compared to locked or distant paths (e.g., dimmed, desaturated, dashed border).

- **Visual Style Selection**:

  - **Component**: This UI element (Cards + Micro-Diorama) **MUST be a shared, reusable component**. It is used here for selection and in the "Mission Setup" screen for read-only display.
  - **Interface**: Direct selection cards.
  - **Interaction**: Click "Tactical Icons" or "Sprites". Selected card is highlighted.
  - **Visual Preview (Micro-Diorama)**: Each card contains a live canvas rendering a representative game scene.
    - **Content**: MUST display at least one of each: Friendly Soldier, Hostile Enemy, Mission Objective or Loot, and an Extraction/Exit segment.
    - **Asset Loading**: The preview must ensure all assets are loaded before rendering. If an asset is missing, a specific placeholder (not black square) must be used.
    - **Rendering**: The preview MUST reflect the currently selected Map Theme and the specific Visual Style of the card.

- **Environment Theme**: Dropdown or Palette to select the active UI/Map theme (e.g., "Default", "Matrix", "Retro").

- **Developer Options**:

  - **Log Level**: Dropdown (DEBUG, INFO, WARN, ERROR, NONE). Controls console output verbosity. Default: INFO (Dev) / ERROR (Prod).
  - **Debug Snapshots**: Toggle. If enabled, the engine records full state snapshots every N ticks for high-fidelity replay debugging.
  - **Debug Overlay**: Toggle. Enables visual debugging aids (coordinates, LOS rays, hidden entities) in-game. (Also toggleable via `~`).

- **Data Management**:

  - **Reset Data**: Clear all local storage and reload (Destructive, with confirmation via Custom Modal). Moved here to prevent accidental clicks.

- **Cloud Synchronization**:

  - **Service Status**: Indicator (e.g., "Online", "Offline", "Error").
  - **Actions**:
    - **Sign In / Connect**: (If disconnected).
    - **Sync Now**: Manually trigger a cloud save.
  - **Error Handling**:
    - If the service is unavailable (e.g., "Firebase not configured"), the "Cloud Sync" section MUST remain visible but show a clear "Service Unavailable" status.
    - **Control Enablement**: Buttons (Sync/Sign In) must be disabled if the backend service is confirmed missing, BUT the UI must explain *why* (e.g., "API Key Missing"). It must NOT look like a broken button.

- **Actions**: "Save & Back".

______________________________________________________________________

## 8.6 Campaign Setup & Strategic UI

To ensure economic clarity, all strategic and setup screens must follow a consistent resource display.

- **Global Resource Header**:
  - **Visibility**: MUST be visible on the Sector Map and Equipment (Ready Room) screens.
  - **Content**:
    - **Scrap**: Displayed in `var(--color-primary)` (Green).
    - **Intel**: Displayed in `var(--color-accent)` (Blue).
  - **Style**: Floating overlay in the top-right or integrated into the top bar, consistent with the `EquipmentScreen` implementation.
- **Meta Stats Display**:
  - **Location**: Visible on the Campaign Screen (e.g., in the footer or a compact header panel).
  - **Content**: Summary of key global metrics (e.g., "Total Kills").
- **Difficulty Selection (Card Selector)**:
  - Replaces the traditional dropdown menu.
  - **Visuals**: A horizontal row of 4 distinct cards.
  - **Interaction**: Single-click selection. Selected card is highlighted.
  - **Card Content**:
    - **Header**: Difficulty Name (e.g., "Ironman").
    - **Icon**: Unique icon or visual cue.
    - **Rules List**: Bullet points defining the constraints.
      - **Simulation**: "Permadeath: Off", "Save: Manual", "Pause: Allowed".
      - **Clone**: "Permadeath: Partial (Cloneable)", "Save: Manual", "Pause: Allowed".
      - **Standard**: "Permadeath: On", "Save: Manual", "Pause: Allowed".
      - **Ironman**: "Permadeath: On", "Save: Auto-Delete", "Pause: Disabled".
- **Tactical Pause Toggle**:
  - Located below the card selector.
  - **Behavior**:
    - **Default**: Checked (Enabled) for Sim, Clone, Standard.
    - **Ironman**: Unchecked and **Disabled** (Grayed out).
    - **Tooltip**: Hovering the disabled checkbox while Ironman is selected must verify: "Tactical Pause is disabled in Ironman mode."
- **Campaign Duration**:
  - Located below Tactical Pause.
  - **Options**: "Short (7 Ranks)" or "Long (13 Ranks)".
  - **Default**: "Long".
- **Theme Selection**:
  - Dropdown or palette selector below difficulty.
- **Unit Style Selection**:
  - **Interface**: Direct selection cards (See [sector-map.md](sector-map.md) Section 8.1.1).
  - **Values**:
    - **Tactical Icons (Default)**: Abstract geometric shapes.
    - **Sprites**: WebP images with high-contrast tactical number overlays.
- **Advanced Options (Collapsible):**
  - **Toggle**: "Show Advanced Settings" (Default: Collapsed).
  - **Content**:
    - **Seed**: Text input (allows pasting a specific seed). Randomize button.
    - **Map Generator**: Dropdown to force a specific generator (e.g., "DenseShip") for all missions, overriding the default procedural selection.
    - **Custom Difficulty**:
      - **Scaling**: Slider (50% - 200%). Affects enemy progression speed.
      - **Scarcity**: Slider (50% - 200%). Affects loot/scrap rewards.
      - **Death Rule**: Dropdown (Simulation, Clone, Iron). Decouples death consequences from the preset difficulty.
- **Settings Persistence**:
  - **Global Settings**: Visual Style (Section 8.1.1) and Environment Theme MUST be stored as global user preferences. They MUST NOT be tied to individual campaign saves and should persist across campaign resets.
  - **Campaign Rules**: Difficulty, Death Rules, and Pause Constraints remain tied to the specific campaign save.
- **Actions**:
  - **Start Campaign**: Commits the configuration. **CRITICAL**: Starting a new campaign MUST clear any cached deployment squad configurations from previous sessions to prevent "Soldier Not Found" errors.
  - **Back**: Returns to Main Menu.
