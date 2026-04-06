# Visual Rendering Rules

## Layer Stacking Order (Z-Index)

To ensure visual clarity and correct occlusion, the renderer must adhere to a strict layer order.

1. **Background Layer:**
   - Floor Tiles
   - Wall Geometry (Base)
   - Static Map Details (Decals)
1. **Ground Decal Layer**:
   - **Zone Indicators**:
     - **Extraction Zone**:
       - **Visibility**: MUST respect Fog of War. Visible only if the cell is **Discovered** or **Visible**, or if Debug Overlay is enabled.
       - **Standard Mode**: MUST render using an appropriate Sprite (e.g., `waypoint` or specific pad graphic).
       - **Tactical Mode**: Render as a high-contrast geometric overlay (e.g., Green Grid).
   - **Static Mission Entities**:
     - **Enemy Spawn Points**:
       - **Requirement**: MUST respect Fog of War. Visible only if the cell is **Discovered** or **Visible**, or if Debug Overlay is enabled.
       - **Standard Mode**: Render using the `spawn_point` WebP sprite.
       - **Tactical Mode**: Render as a distinct abstract icon (e.g., Vent/Crosshair).
     - **Objectives**:
       - **Standard Mode**: Render as a Sprite (e.g., Data Disk).
       - **Tactical Mode**: Render as the `Objective` icon (Target/Flag).
     - **Loot Crates**:
       - **Standard Mode**: Render as a `Crate` Sprite.
       - **Tactical Mode**: Render as a distinct Tactical Icon (e.g., Star/Diamond) or `loot_star.svg`, ignoring the sprite asset.
   - **Unit Style adherence**: If the visual style is set to `TacticalIcons`, ALL map entities must strictly follow the Tactical Mode rules above, using abstract, high-contrast geometric shapes or vector icons.
1. **Unit Layer (Dynamic):**
   - **Soldiers & Enemies:** Must render **ON TOP** of the Ground Decal Layer.
   - _Example:_ A soldier standing on a Spawn Point must obscure the Spawn Point graphic.
   - **Projectiles/Tracers:** Rendered above units.
1. **Fog of War (Shroud):**
   - Obscures Layers 1-3 based on visibility.
1. **Overlay Layer (UI):**
   - Selection Rings/Highlights.
   - Health Bars.
   - Floating Text (Damage Numbers).
   - Movement Paths (Ghosts).
   - Objective Indicators (Icons).

______________________________________________________________________

## Asset Visual Scale

- **Rule**: Game world sprites (Soldiers, Enemies, Objects) must be scaled to approximately **30%** of their raw asset size (approx. 38-40px on a 128px grid) to maintain tactical clarity and avoid overlapping with walls.
- **Consistency**: UI icons and tactical overlays must follow a consistent visual scale to ensure information density.

______________________________________________________________________

## Geometric LOS/LOF Constraints

To ensure consistency between the visual representation and the simulation logic:

- **Door Struts**: Doors only occupy the middle 1/3 of a cell boundary. The outer 1/3 segments (struts) MUST always block LOS and LOF, regardless of the door's state.

- **Unit Precision**: LOS and LOF checks between units MUST account for the unit's physical radius. A single center-to-center ray is insufficient; the simulation should verify that a "fat" ray (or multiple sampled rays) can pass without hitting solid geometry.

- **Corner Cutting**: Shots passing extremely close to wall corners MUST be blocked if any part of the unit's radius would collide with the corner.
