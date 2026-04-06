# Specification System

This document explains how the Voidlock specification is organized, how agents should navigate it, and the quality bar for spec content.

The specs live in `docs/spec/`. The entry point is [`docs/spec/index.md`](spec/index.md) (the Game Design Document index).

______________________________________________________________________

## 1. Principles

### Living Documents

Specs describe the system **as it exists or is actively being built**. They are not changelogs.

- **Current State Only**: No "Removed" features, no "Old" behaviors. If a feature is removed, delete its section.
- **No Code**: Specs describe **behavior and rules**, not implementation (no class names, no function signatures). Code references belong in ADRs or GEMINI.md.
- **Source of Truth**: If code contradicts the spec, **the code is a bug** (unless the spec is outdated, in which case update the spec first, then fix the code).
- **DRY**: A concept is defined in exactly one place. Other files cross-reference it. If you find yourself copying a paragraph, you're in the wrong file.

### Comprehensive Over Brief

Every spec entry should answer the question: *"Could an agent implement this from the spec alone, without reading the existing code?"* If not, the spec is underspecified.

For UI screens this means specifying:

- **Layout**: Exact structure (fixed widths, flex ratios, responsive breakpoints). Not "40/60 split" but "left pane 360px fixed, right pane fills remaining width."
- **Content**: Every element visible on screen, what data it shows, what states it can be in.
- **Interaction**: Every clickable/tappable/keyboard-navigable element, what it does, feedback on hover/focus/active.
- **Responsive**: How the layout adapts at desktop (>=1024px), tablet (768-1023px), mobile (\<768px). Which elements collapse, reflow, or hide.
- **Edge cases**: Empty states, error states, loading states, overflow behavior.
- **Cross-references**: Links to related game rules (e.g., deployment UI links to mission.md for deployment *constraints*).

For game systems this means specifying:

- **Rules**: The complete behavioral contract. Formulas with units.
- **Invariants**: What must always be true.
- **Boundary conditions**: What happens at extremes (0 HP, max speed, empty inventory).

______________________________________________________________________

## 2. Taxonomy

The spec tree is organized by **separation of concerns**: game rules vs. presentation vs. cross-cutting systems.

```
docs/spec/
├── index.md              # GDD: scope, design pillars, navigation to all specs
│
│  ── Core Game Systems (engine-side, deterministic) ──
├── simulation.md         # Tick loop, determinism, PRNG, time scaling, persistence
├── map.md                # Grid, boundaries, rooms, corridors, generation constraints
├── mission.md            # Objective types, success/failure, entities, deployment rules
├── combat_units.md       # Soldier stats, weapons, accuracy model
├── enemies.md            # Enemy archetypes, stats, aggro, roaming
├── commands.md           # Command protocol, channeling, timed actions
├── ai.md                 # Enemy AI, soldier autonomy, the Director
├── items.md              # Global inventory, consumables, commander abilities
│
│  ── Strategic Layer ──
├── campaign.md           # Sector map logic, economy, roster, difficulty levels
├── tutorial.md           # Prologue, progressive disclosure, gating
│
│  ── Creative ──
├── identity.md           # Core fantasy, corporate tone, naming, visual identity, audio
│
│  ── User Interface (presentation) ──
└── ui/
    ├── index.md          # Screen flow state machine, shared components, campaign shell
    │
    │  ── Cross-cutting ──
    ├── style.md          # Visual style: typography, casing, scrollbars, i18n, themes,
    │                     #   transitions, CRT effects, modals, resilience
    ├── input.md          # Global input model: keyboard-first, mouse, touch, focus
    │                     #   management, accessibility, shortcut overlay, responsive rules
    ├── rendering.md      # Canvas rendering: layer stacking, fog of war, asset scale,
    │                     #   LOS/LOF visual constraints, unit style modes
    ├── debug.md          # Debug overlay, world state export, legacy requirements
    │
    │  ── Per-Screen ──
    ├── main-menu.md      # Splash, buttons, layout, keyboard nav
    ├── sector-map.md     # Map visualization, campaign setup, difficulty selection
    ├── mission-config.md # Config screen, squad loadout, map options
    ├── mission.md        # HUD layout, deployment UI, speed control, command menu
    ├── debrief.md        # Post-mission summary, replay viewport, playback controls
    └── statistics.md     # Service Record (lifetime stats)
```

### Where does X go?

| Question | Answer |
|----------|--------|
| "How does the accuracy formula work?" | `combat_units.md` — it's a game rule |
| "What does the HUD look like during combat?" | `ui/mission.md` — it's screen layout |
| "How does keyboard navigation work?" | `ui/input.md` for global patterns; `ui/mission.md` for the command menu specifically |
| "What color are Elite nodes on the sector map?" | `ui/sector-map.md` — visual presentation |
| "When does a mission succeed?" | `mission.md` — game rule |
| "What happens when you click Deploy?" | `ui/mission.md` for the UI interaction; `mission.md` for the deployment constraints |
| "What font do we use?" | `ui/style.md` — cross-cutting visual rule |
| "How does the Director spawn enemies?" | `ai.md` — game logic |
| "What tone does MOTHER use?" | `identity.md` — creative direction |
| "How does the replay player work on mobile?" | `ui/debrief.md` — screen-specific responsive rules |

### Boundaries

- **Game rules** (`spec/*.md`) MUST NOT describe how things look. They define *what* happens.
- **UI specs** (`spec/ui/*.md`) MUST NOT define game logic. They describe *how things are presented and interacted with*.
- **Cross-cutting UI** (`style.md`, `input.md`, `rendering.md`) defines patterns that apply to multiple screens. Per-screen files reference them, not duplicate them.
- **Per-screen files** are self-contained for their screen. An agent working on the debrief screen reads `debrief.md` and maybe `style.md` or `input.md` — not every other screen file.

______________________________________________________________________

## 3. Agent Navigation Guide

### Reading strategy

1. **Always start with `docs/spec/index.md`** to orient yourself in the spec tree.
1. **Read the specific file(s)** for the system you're working on.
1. **Follow cross-references** — if a UI file says "see mission.md for deployment rules", read that section.
1. **Check ADRs** for *why* decisions were made (architecture rationale). Specs say *what*; ADRs say *why*.

### What to read for common tasks

| Task | Read |
|------|------|
| Fix a bug in combat | `combat_units.md`, `commands.md` |
| Add a new enemy type | `enemies.md`, `ai.md`, `items.md` (for drops) |
| Work on sector map screen | `ui/sector-map.md`, `campaign.md`, `ui/input.md` |
| Fix keyboard navigation | `ui/input.md`, then the specific screen file |
| Add a new UI screen | `ui/index.md` (screen flow), `ui/style.md`, `ui/input.md` |
| Work on the tutorial | `tutorial.md`, `ui/mission.md` |
| Change visual rendering | `ui/rendering.md`, `identity.md` |
| Localization work | `ui/style.md` (i18n section), `identity.md` (corporate voice) |

### Updating specs

When you change game behavior or UI, **update the spec first** (or at least simultaneously). A code change without a spec update creates drift.

- If you're adding a feature: add the spec entry, then implement.
- If you're fixing a bug where spec was wrong: fix the spec, note why.
- If you're fixing a bug where code diverged from spec: fix the code to match the spec.

______________________________________________________________________

## 4. Quality Checklist

Before considering a spec section "done", verify:

- [ ] **Implementable**: An agent unfamiliar with the codebase could build it from this spec alone.
- [ ] **Complete**: All states, interactions, and edge cases are covered. No "TBD" or vague language.
- [ ] **Responsive**: For UI specs, behavior at desktop/tablet/mobile breakpoints is specified.
- [ ] **Accessible**: Keyboard navigation, focus behavior, and touch targets are defined.
- [ ] **Cross-referenced**: Related specs are linked, not duplicated.
- [ ] **No code**: Implementation details (class names, CSS selectors) are absent.
- [ ] **Testable**: Each requirement could be turned into an acceptance test.

______________________________________________________________________

## 5. Related Documents

| Document | Purpose |
|----------|---------|
| `docs/ARCHITECTURE.md` | High-level module boundaries and technology stack |
| `docs/adr/*.md` | Architecture Decision Records — rationale for *why* |
| `docs/user_stories/*.md` | User-facing acceptance criteria for features |
| `docs/dev_guide.md` | Developer onboarding and workflow conventions |
| `AGENTS.md` | AI agent operational guide (build commands, jj, beads) |
