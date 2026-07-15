# src/renderer/i18n

Internationalization for all user-facing renderer text.

## Files

- `index.ts`: `t(key, params?)` translation function and `applyLocale()`. Locale selection persists via ConfigManager.
- `keys.ts`: `I18nKeys` — the canonical, nested map of translation key constants. Always reference keys through this object, never raw strings.
- `locales/`: One file per locale/tone variant: `en-standard`, `en-corporate` (default; corporate euphemism tone), `pl`, `pl-corporate`.

## Conventions

- New user-visible strings need a key in `keys.ts` plus entries in ALL locale files.
- Components must call `t()` at render time (not at construction) so locale switches take effect on the next render.
- Tests asserting on UI text should either force a locale or assert via keys — `en-corporate` is the default and its strings differ from `en-standard`.
