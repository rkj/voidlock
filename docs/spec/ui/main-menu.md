# Main Menu

## Layout

- **Structure**: Flexbox column, centered, max-width 520px with responsive clamping.
- **Background**: Dual radial gradient (cyan top-left, blue bottom-right, ~8% opacity each) over the dark base. A watermark of the Voidlock logo at ~18% opacity, slightly overscaled (1.02x), adds depth. Contrast and saturation are subtly boosted (1.08 / 1.05).

## Title Splash Animation

On first load, a cinematic splash sequence plays before the menu becomes interactive:

1. Logo image displays full-screen while menu content is dimmed (opacity 0.3).
1. Image scales up slightly and translates upward over ~1.8s (ease-out).
1. Menu content fades in and returns to normal scale.
1. Focus auto-transfers to the first button after the animation completes.

- **Reduced Motion**: If `prefers-reduced-motion` is set, the splash completes near-instantly (0.01ms duration).
- **Testing**: Splash is disabled entirely in E2E / headless environments.

## Content

- **Title**: `<h1>` "Voidlock" — primary heading.
- **Subtitle**: Localized tagline via `t("menu.subtitle")`.
- **Version**: `v${VERSION}` displayed in small (0.8em), dimmed text below the subtitle.

## Buttons

Vertical stack in a `.menu-button-container`, gap 12px:

| Key | Button | Action |
|-----|--------|--------|
| — | **Campaign** | Enter Campaign Mode (new or continue) |
| — | **Custom Mission** | Enter Mission Setup for standalone play |
| — | **Engineering** | Open Engineering Bay (meta-progression) |
| — | **Statistics** | Open Service Record (lifetime stats) |
| — | **Settings** | Open Global Settings |

- **Style**: Monospace font, 1.2em, max-width 300px (clamped to viewport). Standard border + hover effects matching the terminal aesthetic.
- **Mobile (coarse pointer)**: Buttons expand to full width (max 350px), min-height 44px, padded 12px 24px for touch targets.

## Import Section

- Below the button stack: a file input labeled via `t("menu.import")`.
- Accepts `.json` replay files for deterministic replay loading.

## Keyboard Navigation

- **Arrow Keys** (Up/Down): Navigate between buttons via `UIUtils.handleArrowNavigation()` (vertical orientation).
- **Enter**: Activate the focused button.
- **Focus Trapping**: Focus is confined to the menu container — Tab does not escape to browser chrome.
- **Auto-Focus**: First button receives focus after splash animation completes, or immediately if splash is skipped.

## Responsive Behavior

- **Short viewports** (max-height 780px): Reduced padding, layout shifts to `flex-start` alignment.
- **Mobile**: See button sizing above. All interactive elements meet the 44px minimum touch target.
