# Global Input Model

This file defines input patterns that apply across all screens. For mission-specific controls (the command menu), see [mission.md](mission.md).

______________________________________________________________________

## Keyboard-First Philosophy

Every UI element (buttons, lists, map tiles, sliders) MUST be navigable and actionable via keyboard. Mouse and touch are secondary input methods that mirror keyboard capabilities.

### Navigation Conventions

| Key | Behavior | Scope |
|-----|----------|-------|
| Arrow Up/Down | Move focus between items in a vertical list or menu | All screens |
| Arrow Left/Right | Move focus horizontally (tabs, card selectors, slider adjustment) | Context-dependent |
| Enter | Activate the focused element | All screens |
| ESC | Go back one level, close modal, cancel current action | All screens |
| Tab | Move focus to next focusable element (within trapped region) | All screens |
| Shift+Tab | Move focus to previous focusable element | All screens |
| Space | Toggle (checkboxes, pause) or activate (buttons) | Context-dependent |
| `?` (Shift+/) | Toggle the keyboard shortcut reference overlay | All screens |

### Focus Management

- **Visual Indicator**: The currently focused element MUST have a visible focus ring or highlight. Never rely solely on the browser default outline.
- **Post-Action Stability**: When an interactive element is removed or replaced (e.g., purchasing an item, recruiting a soldier), focus MUST move to the newly created element or the nearest logical sibling. It MUST NOT reset to the top of the page or the "Back" button.
- **Tab Traps**: Modal dialogs and complex panels (Armory, deployment, settings) MUST trap focus — Tab/Shift+Tab cycles within the container and does not escape to browser chrome or underlying layers.
- **Skip Inaccessible**: Arrow and Tab navigation MUST skip disabled, inactive, or purely decorative elements (e.g., the "Remove X" on a mandatory weapon slot).
- **Auto-Focus**: When a screen or modal opens, focus MUST land on the first actionable element (not a heading or label).

### Shortcut Reference Overlay

- **Trigger**: `?` (Shift + /) from any screen.
- **Content**: A modal displaying all keyboard shortcuts relevant to the **current context** (screen + active submenu).
- **Style**: Themed modal matching the game aesthetic (see [style.md](style.md)).
- **Dismissal**: ESC or `?` again.

______________________________________________________________________

## Mouse Interaction

- **Click**: Primary action (select, activate, navigate).
- **Double-Click**: Quick action shortcut (e.g., auto-fill deployment slot, quick-equip item).
- **Drag & Drop**: Used for deployment (soldier to spawn point), equipment (item to paper doll slot), and reordering.
- **Hover**: Shows tooltip (`title` attribute) on stat icons, buttons, and interactive elements. Hover state MUST be visually distinct (color shift, underline, or glow).
- **Right-Click**: Reserved for browser context menu. NOT used for game interactions.
- **Scroll**: Mouse wheel scrolls internally within overflow containers (panel lists, map zoom). Never scrolls the page body.

______________________________________________________________________

## Touch Interaction

For devices with coarse pointer (touch screens):

- **Tap**: Equivalent to click.
- **Long-Press** (500ms): Equivalent to hover (shows tooltip or context info). On map: opens context menu.
- **Drag**: Equivalent to mouse drag (deployment, equipment).
- **Pinch-to-Zoom**: Camera zoom on the mission map canvas.
- **Two-Finger Pan**: Camera pan on the mission map canvas.
- **Swipe**: Not used for primary navigation (too easy to trigger accidentally during tactical play).

### Touch Target Sizing

All interactive elements MUST meet a minimum touch target of **44x44px** on touch devices. This applies to:

- Buttons (including inline icon buttons)
- List items in selection menus
- Sector map nodes
- Slider handles
- Checkbox/toggle controls

Elements smaller than 44px visually MUST have padding or invisible hit areas that extend to 44px.

______________________________________________________________________

## Responsive Layout Breakpoints

These breakpoints apply globally. Per-screen adaptations are specified in each screen's file.

| Tier | Width | Behavior |
|------|-------|----------|
| Desktop | >= 1024px | Full layout — all panels visible, comfortable spacing |
| Tablet | 768 - 1023px | Panels may be narrower, some secondary info collapsed |
| Mobile | < 768px | Sidebars collapse to drawers/overlays, single-column where needed |

### Compact Mode (< 768px)

- Sidebars (Squad List, Objectives, Command Panel) MUST collapse into toggleable drawers or bottom sheets.
- Primary content (canvas, main panel) fills the viewport.
- Navigation switches from horizontal tabs to a hamburger menu or bottom tab bar.

### High-DPI / Retina

- UI scaling factor MUST adjust for high-DPI displays to maintain readability.
- Canvas rendering MUST use `devicePixelRatio` for crisp output.

______________________________________________________________________

## Reduced Motion

If `prefers-reduced-motion` is set:

- All transition durations reduce to near-zero (< 10ms).
- Pulse/glow animations are disabled or replaced with static highlights.
- Splash/intro animations are skipped.
- Scrolling remains smooth (it's functional, not decorative).
