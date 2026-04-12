# src/renderer

Main thread rendering logic and user interface for Voidlock.

## Key Files

- `main.ts`: Entry point. Instantiates and starts GameApp.
- `ThemeManager.ts`: Centralizes visual theming by resolving CSS variables and managing assets. Complies with ADR 0061, using `document.documentElement` for global variable resolution and providing `applyToCanvas` for clean color application in the rendering layers.
- `GameShell.ts`: Main application layout and top-level DOM elements.
- `ConfigManager.ts`: Persistent game configuration in LocalStorage.
- `InputDispatcher.ts`: Centralized keyboard/mouse/touch event dispatcher with priority-based handling (ADR 0037).
- `InputManager.ts`: Tactical input context — shortcuts, mouse/touch interactions, drag-and-drop deployment (ADR 0038).
- `MenuController.ts`: Tactical command menu orchestration. Implements **Tutorial Input Gating**, restricting allowed actions based on the current tutorial step in the prologue. Disabled options are automatically dimmed and non-interactive.
- `Renderer.ts`: Layered rendering compositor (ADR 0018).
- `ScreenManager.ts`: Screen transitions, history, URL hash sync.
- `jsx.ts` / `jsx-types.d.ts`: Custom JSX factory for Vanilla TSX (ADR 0051). Fully modular; no longer relies on window globals.

## Subdirectories

- `app/`: Application lifecycle — GameApp (central orchestrator), AppContext, InputBinder.
- `campaign/`: Campaign UI layer and state persistence.
- `components/`: Reusable UI components (SquadBuilder, etc.).
- `controllers/`: Decoupled logic managers (StateMachine, Selection, CommandBuilder, RoomDiscovery, TargetOverlay).
- `i18n/`: Internationalization system. Implements `t()` function for message ID based translations with support for multiple locales (`en-standard`, `en-corporate`, `pl`).
- `screens/`: Screen implementations (Campaign, Debrief, Equipment, Statistics, MissionSetup).
- `ui/`: UI component library (HUD panels, MenuRenderer, ModalService, SoldierInspector).
- `visuals/`: Canvas rendering layers (MapLayer, UnitLayer, EffectLayer, OverlayLayer).
- `utils/`: Rendering utilities.

## Architecture

- Receives immutable GameState snapshots from the engine worker.
- No simulation logic — purely presentation.
- Vanilla TypeScript + custom JSX (no React/Vue/Angular).
- See `docs/ARCHITECTURE.md` for full system overview, relevant ADRs for specific decisions.
- See `docs/SPEC.md` for spec organization. UI specs are in `docs/spec/ui/` — start with `docs/spec/ui/index.md`.
