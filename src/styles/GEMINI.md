# src/styles

This directory contains global and component-specific stylesheets for Voidlock.

## Files

- `main.css`: Pure `@import` manifest. **Import order is cascade order** — later
  files override earlier ones at equal specificity, and `mobile.css` must stay last.
- `tokens.css`: CSS variables (`:root`), themes, phosphor modes, focus management.
- `base.css`: Screens, transitions, title bar, centered/mission screen layout.
- `controls.css`: Buttons, form controls, lists.
- `setup.css`: Mission setup screen layout.
- `hud.css`: Top bar, threat indicator, HUD panels.
- `layout-utilities.css`: Flex/spacing utilities, scrollbar discipline.
- `components.css`: Panels, badges, stats grid, style preview, equipment slots, cards.
- `debrief.css`: Debrief screen, summary/replay panes, playback controls.
- `campaign-map.css`: Sector map viewport, campaign nodes, scanline/grain overlays.
- `squad-builder.css`: Squad builder drag & drop.
- `modal.css`: Modal system, event modal choices, keyboard help overlay.
- `campaign-shell.css`: Campaign shell top bar/tabs/footer, summary screen.
- `cloud-sync.css`: Cloud sync indicator.
- `soldier-inspector.css`: Soldier inspector panel.
- `hud-manager.css`: HUDManager widgets, deployment, objectives, enemy intel, game over.
- `soldier-widget.css`: Soldier widget/cards, roster, container queries.
- `mobile.css`: Mobile responsiveness (ADR 0038) + inspect popover. Keep last.
- `advisor.css`: Styles for the Advisor ("Mother") overlay (runtime-injected, not in manifest).
- `tutorial.css`: Tutorial highlights and directives (linked separately in index.html).

## CSS Theming (ADR 0061)

Voidlock uses CSS custom properties (variables) for all visual colors and styles to support dynamic theming.

### Usage Guidelines

- **Always use variables**: Use `var(--color-name)` instead of hardcoded hex/rgb values.
- **Themed overrides**: Themes are implemented by adding a class to `<body>` (e.g., `.theme-industrial`) and overriding variables within that scope.
- **Canvas resolution**: Use `ThemeManager.getColor('--var-name')` to resolve variables for canvas drawing.

### Key Variables

- `--color-primary`: Main interactive color (e.g., green).
- `--color-accent`: Secondary interactive color (e.g., blue).
- `--color-bg`: Base background color.
- `--color-surface`: Surface background for panels.
- `--color-surface-elevated`: Elevated surface for cards and modals.
- `--color-border`: Standard border color.
- `--color-text`: Primary text color.
- `--color-text-dim`: Dimmed/muted text color.

## Relevant Specs

- [Visual style](../../docs/spec/ui/style.md) — typography, casing, scrollbars, CRT effects, themes, transitions
- [Creative identity](../../docs/spec/identity.md) — terminal aesthetic, color modes, corporate tone

## Related ADRs

- [ADR 0061: CSS Theming via Variables](../../docs/adr/0061-css-theming-variables.md)
