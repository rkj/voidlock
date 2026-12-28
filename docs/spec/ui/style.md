# Visual Style & Standards

This file defines visual rules that apply across all screens. For the creative identity (corporate tone, naming), see [identity.md](../identity.md). For canvas rendering specifics, see [rendering.md](rendering.md).

______________________________________________________________________

## Screen Transitions

All screen changes MUST be accompanied by a snappy, tactical transition animation.

- **Duration**: MUST complete in under **200ms** (recommended: 150ms).
- **Motion**: Subtle "Fade-In" or "Slide-Up" effects reinforcing the terminal aesthetic.
- **Reduced Motion**: See [input.md](input.md) — near-zero duration when preference is set.

______________________________________________________________________

## Terminal Aesthetic (CRT Effects)

The game is presented as a corporate remote operations terminal. The existing green-on-dark palette (`#0f0` primary, `#1a1a1a` background) supports this.

- **Scanline Overlay**: Horizontal lines at 2px intervals, 5-8% opacity. Applied via CSS, not canvas.
- **Phosphor Glow**: Subtle text-shadow on primary-colored text (green or amber).
- **Screen Curvature**: Very subtle border-radius on the outer container.
- **Flicker**: Optional 0.02s opacity pulse on state transitions.
- **Performance**: CRT effects MUST NOT impact frame rate or input latency. CSS-only, no JS animation.

### Color Modes (Themes)

- **Green Phosphor** (default): `#0f0` primary — classic terminal.
- **Amber Phosphor**: `#ffb000` primary — warm CRT variant.
- Themes are selectable in Settings. Theme selection persists globally (not per-campaign).

______________________________________________________________________

## Typography

### Casing Standards

- **Strict Title Case**: All UI buttons, headers, menu actions, and labels MUST use **Title Case** (e.g., "Deploy Squad", "Enter Shop").
- **No All-Caps**: Forbidden except for established acronyms (HUD, XP, HP). Shouting effects use font weight or color, not casing.

### Font

- **Monospace throughout** for data readouts, menus, and labels. Consistent with the terminal aesthetic.
- **Body text** (narrative, descriptions): May use the same monospace font or a readable sans-serif if legibility requires it.

______________________________________________________________________

## Scrollbar Discipline

- **No Global Scroll**: `<body>` MUST NEVER display a scrollbar. The game viewport is fixed.
- **Panel Scrolling**: Content exceeding container height scrolls internally.
- **Scroll Visibility**: Scrollbars styled unobtrusively but remain visible to indicate overflow. Never hidden completely (user must know content continues).

______________________________________________________________________

## Modal System (System Notifications)

- **No Native Dialogs**: The game MUST NOT use `alert()`, `confirm()`, or `prompt()`.
- **Destructive Confirmations**: A dialog whose primary button destroys something opens with Cancel focused, and Enter and Space press only the focused button. Aborting a mission holds it completely (0.0x), not at the 0.1x of a pause, until the player answers.
- **Custom Modals**: All notifications use a themed `ModalService` overlay.
- **Style**: Dark, themed to match the CRT/terminal aesthetic.
- **Use Cases**:
  - Confirmation actions (Reset Data, Abort Mission).
  - Critical errors (Save Corrupted).
  - Narrative Events (Campaign encounters).
- **Behavior**: Modals trap focus (see [input.md](input.md)), dim the background, and are dismissed via ESC or explicit button.

______________________________________________________________________

## Error Resilience

The application must remain navigable even after a catastrophic crash.

- **Global Error Handling**: A top-level error listener MUST be active from page load.
- **Panic Recovery**: On unhandled exception/rejection:
  1. Force Main Menu visible (`display: flex`).
  1. Hide all other screens.
  1. Log error to console.
- **Emergency Reset**: The "Reset Data" button MUST initialize independently of the main bundle (inline script) so users can wipe corrupted state even if the game fails to start.
- **Defensive Parsing**: Resilient to `JSON.parse` failures and missing asset manifests.

______________________________________________________________________

## Internationalization (i18n)

All user-facing strings MUST be referenced by message ID via the `t()` function (ADR 0060). No hardcoded display text in source files.

### Locales

Every supported language ships with **two voice variants** (standard + corporate):

| Locale | Voice | Example |
|--------|-------|---------|
| `en-standard` | Standard gaming English | "Campaign", "Settings", "Kills" |
| `en-corporate` | Themed corporate English | "Active Contracts", "Terminal", "Biological Neutralizations" |
| `pl` | Polish standard | "Kampania", "Ustawienia", "Zabojstwa" |
| `pl-corporate` | Polish corporate-themed | (Corporate Polish voice) |

- **Default locale**: `en-corporate` (preserves creative identity).
- **Selection**: Available in Settings screen. Persisted via `ConfigManager`.
- **Locale change**: Triggers a full screen re-render. No partial hot-swap.
- **Voice convention**: Corporate variant is the game's identity. Both variants MUST be created for every new language.
- **Excluded from localization**: Debug logging, room structural labels (Corridor, Cargo Bay).
