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

## Tactical Mode Unit Symbols

Colour says whose side a symbol is on; outlines and lines say what it is doing.

- **Soldiers:** a disc in the theme's primary colour (green by default) with the soldier's number. The fill never changes, and a soldier is never filled with the aliens' red.
  - **White ring:** the soldier is firing or fighting.
  - **Cyan ring:** the soldier is channeling (collecting or extracting). A progress bar shows how far.
  - **Dashed path:** where a moving soldier is going.
  - The map has no selected soldier (see `mission.md`). Dead and extracted soldiers are not drawn.
- **Aliens:** red, black-outlined shapes. Tactical target keys appear while selecting a target. The shape is the type: triangle (Xeno Mite), diamond (Warrior Drone), octagon (Acid Spitter), hexagon (Praetorian Guard), claw star (Lurker), dart (Acid Marksman), cross (Brood Tender), ram's head like a T (Breacher), horseshoe magnet (Signal Leech), circle (any other). The Hive is a square in the hive colour. The Hostile Contact Metrics list shows each type's symbol beside its name.
- **Alien cues:** orange rays when a Lurker starts to pursue; a dashed red line filling towards its target while an Acid Marksman aims; a green link from a Brood Tender to the alien it is healing, and a green ring when the heal lands; an orange bar with a red rim filling over a door that a Breacher is breaking (shown with the door, even when the Breacher is out of sight); an orange zigzag running from a sentry to the Signal Leech that is shooting it.
- **Sentries:** a disc in the theme's information colour with a "T", in the middle of its cell. Once damaged it has a health bar, green above half and red below; a destroyed sentry is gone.
- **Doors:** a closed door is two yellow leaves in the wall and a locked one red. An open door is a gap between its two wall stubs. A destroyed door is that gap with torn, rust-orange stumps and pieces on the floor; it cannot be closed or locked.

______________________________________________________________________

## Asset Visual Scale

- **Rule**: Game world sprites (Soldiers, Enemies, Objects) must be scaled to approximately **30%** of their raw asset size (approx. 38-40px on a 128px grid) to maintain tactical clarity and avoid overlapping with walls.
- **Consistency**: UI icons and tactical overlays must follow a consistent visual scale to ensure information density.

______________________________________________________________________

## Geometric LOS/LOF Constraints

To ensure consistency between the visual representation and the simulation logic:

- **Door Struts**: Doors only occupy the middle 1/3 of a cell boundary. The outer 1/3 segments (struts) MUST always block LOS and LOF, regardless of the door's state.

- **Unit Precision**: LOS and LOF checks between units MUST account for the unit's physical radius. A single center-to-center ray is insufficient; the simulation should verify that a "fat" ray (or multiple sampled rays) can pass without hitting solid geometry. A door opening is narrower than a unit, so there the shot's own line decides: through the middle third it passes, through a strut it does not.

- **Corner Cutting**: Shots passing extremely close to wall corners MUST be blocked if any part of the unit's radius would collide with the corner.
