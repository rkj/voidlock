# tests/e2e

End-to-End (E2E) visual tests for Voidlock, using Puppeteer and Vitest.

## Purpose

To verify visual fidelity and critical user journeys that cannot be fully tested in a JSDOM environment, such as:

- Z-Index layering issues.
- CSS layout and scrollbar behavior.
- Canvas rendering.

## Structure & Tiers (voidlock-283w9 triage)

- `journeys/` — the **default gate**: critical user journeys, run by `npm run test:e2e`.
- `repro/` — one-off ticket reproductions, **excluded from the default run**. Run a specific file on demand:
  `E2E_ALL=1 npx vitest run --config vitest.config.e2e.ts tests/e2e/repro/<file>`
- `__baselines__/` — tracked golden images for pixel comparison (`utils/screenshot.ts`).
- `__snapshots__/` / `screenshots/` — capture output, gitignored.
- `utils/puppeteer.ts` — browser/page lifecycle helpers; `setup.ts` starts/stops the Vite dev server (port in `config.ts`).

## Conventions

- Every test must assert something. Pure screenshot/HTML-dump "tests" are not tests — capture ad hoc and don't commit the file (10 such files were deleted in the triage).
- `it.skip`/`describe.skip` must carry a comment with a bead id explaining why (see voidlock-h9e8d for the current skips).
- Prefer `page.waitForSelector`/`waitForFunction` over fixed sleeps; fixed sleeps are the main source of suite slowness and flakiness (see the sleep-burn-down bead).
- Name ticket reproductions `regression_<ticket>_<slug>.test.ts`.

## Usage

```bash
npm run test:e2e                 # default gate (journeys/)
E2E_ALL=1 npx vitest run --config vitest.config.e2e.ts   # everything, slow
npm run screenshot:update        # refresh __baselines__
```

The runner automatically starts the Vite dev server before tests and stops it afterwards.

## Best Practices

- **Wait Strategies**: Prefer `waitUntil: "load"` over `networkidle2` for page loads and navigations. Persistent network noise from Firebase can cause `networkidle2` to timeout.
- **Click Stability**: When clicking buttons that trigger transitions or layout shifts, ensure the element is visible (`{ visible: true }`) and consider a small stabilization delay (e.g., 500ms) to avoid "not clickable" errors in emulated environments.
- **Locale**: The app's default locale is `en-corporate`; assert UI strings via `I18nKeys` + the locale map, not hardcoded English literals.

## Related ADRs

- [ADR 0027: Integration & End-to-End Testing Strategy](../../docs/adr/0027-integration-testing-strategy.md)
