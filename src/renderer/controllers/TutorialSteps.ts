import type { TutorialManager, TutorialSelection } from "./TutorialManager";
import { GameState } from "@src/shared/types";
import { CommandType, type Command } from "@src/shared/types";
import type { Vector2 } from "@src/shared/types/geometry";
import { MathUtils } from "@src/shared/utils/MathUtils";
import type { MenuState } from "@src/renderer/MenuConfig";
import { t, getCurrentLocale } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { isTouchScreen } from "@src/renderer/utils/isTouchScreen";

export interface AdvisorAction {
  label: string;
  onClick: () => void;
}

export interface AdvisorMessage {
  id: string;
  text: string;
  title?: string;
  illustration?: string;
  portrait?: string;
  duration?: number;
  contactNotice?: boolean;
  blocking?: boolean;
  actions?: AdvisorAction[];
}

export interface TutorialStep {
  id: string;
  directive: string;
  directiveMobile?: string;
  highlightTarget?: { selector?: string; cell?: { x: number; y: number } };
  dynamicHighlight?: (state: GameState, menuState: string, selection: TutorialSelection) => { selector?: string; cell?: { x: number; y: number } } | null;
  condition: (state: GameState, manager: TutorialManager) => boolean;
  message?: AdvisorMessage;
  onEnter?: (manager: TutorialManager, state: GameState) => void;
  onComplete?: (manager: TutorialManager, state: GameState) => void;
  inputGate?: {
    allowedActions: string[];
  };
  forceDisplay?: boolean;
  /** What to say while the order asked for is being carried out. */
  directiveUnderway?: string;
  /** The same once the progress bar is up, where it differs. */
  directiveChanneling?: string;
  /** The game is meant to be paused here, so there is nothing to say about it. */
  pausedByDesign?: boolean;
  /** The message's text, where it depends on the mission's rules. */
  messageText?: (manager: TutorialManager, state: GameState) => string;
  /** The marked control is out of view on a phone. */
  desktopHighlightOnly?: boolean;
  /** Read and closed with Continue: the step ends with its message. */
  completesOnDismiss?: boolean;
  /** For a step that waits for a resume: what to say once the game runs. */
  directiveWhileRunning?: string;
  /** What to say instead when the alien is dead and there is nothing to watch. */
  directiveAlienDead?: string;
  directiveAlienDeadMobile?: string;
  /** Teaches a player action: never skipped because of what happened earlier. */
  requiresAction?: boolean;
  timeoutMs?: number;
  /**
   * Set on the steps that wait for the player: the same instruction put more
   * plainly, shown after a while without any input.
   */
  reminder?: string;
  reminderMobile?: string;
  /** Whether an order the player gave is the one this step asked for. */
  isAskedOrder?: (command: Command, state: GameState) => boolean;
  /** The menus the order goes through; being in another one is a wrong turn. */
  menuPath?: MenuState[];
}

function isAtObjective(state: GameState, target: Vector2): boolean {
  const cell = state.objectives.find(o => o.id === "prologue-disk" || o.kind === "Recover")?.targetCell;
  return !!cell && MathUtils.getDistance(target, cell) < 1.5;
}

/** Point at the menu entry to use next: the order, then its mode or target. */
const menuItem = (index: number) => ({ selector: `.command-item[data-index='${index}']` });

let _cachedSteps: TutorialStep[] | null = null;
let _cachedLocale: string | null = null;

export function getPrologueSteps(): TutorialStep[] {
  const currentLocale = getCurrentLocale();
  if (_cachedSteps && _cachedLocale === currentLocale) {
    return _cachedSteps;
  }

  _cachedLocale = currentLocale;
  _cachedSteps = [
    {
      id: "observe",
      directive: t(I18nKeys.tutorial.prologue.step_observe_directive),
      highlightTarget: { selector: ".soldier-card" },
      desktopHighlightOnly: true,
      condition: (state, manager) => manager.checkUnitMovedFromStart(state),
      message: {
        id: "start",
        title: t(I18nKeys.tutorial.prologue.step_observe_title),
        text: t(I18nKeys.tutorial.prologue.step_observe_text),
        illustration: "bg_station",
        portrait: "logo_gemini",
        blocking: true,
      },
      onEnter: (manager, state) => {
        manager.captureInitialPositions(state);
      },
      inputGate: { allowedActions: [] },
      timeoutMs: 30000,
    },
    {
      id: "doors",
      directive: t(I18nKeys.tutorial.prologue.step_observe_directive),
      condition: (state, manager) => manager.checkDoorOpened(state),
      inputGate: { allowedActions: [] },
      timeoutMs: 20000,
    },
    {
      id: "combat",
      directive: t(I18nKeys.tutorial.prologue.step_observe_directive),
      condition: (state, manager) => manager.checkEnemyTookDamage(state),
      onEnter: (manager) => {
        manager.highlightElement("#top-threat-container");
      },
      // The advisor speaks at the first damage, and holds the game while it does.
      onComplete: (manager, state) => {
        if (manager.checkEnemyTookDamage(state)) manager.announce({
            id: "enemy_sighted",
            title: t(I18nKeys.tutorial.prologue.step_combat_title),
            text: t(I18nKeys.tutorial.prologue.step_combat_text),
            portrait: "logo_gemini",
            blocking: true,
          });
      },
      timeoutMs: 30000,
      inputGate: { allowedActions: [] }
    },
    {
      id: "pause",
      directive: t(I18nKeys.tutorial.prologue.step_pause_directive),
      directiveMobile: t(I18nKeys.tutorial.prologue.step_pause_directive_mobile),
      reminder: t(I18nKeys.tutorial.prologue.step_pause_reminder),
      reminderMobile: t(I18nKeys.tutorial.prologue.step_pause_reminder_mobile),
      highlightTarget: { selector: "#btn-pause-toggle" },
      condition: (state, manager) => manager.checkPauseToggled(state),
      requiresAction: true,
      pausedByDesign: true,
      inputGate: { allowedActions: ["TOGGLE_PAUSE"] }
    },
    {
      id: "ui_tour",
      directive: t(I18nKeys.tutorial.prologue.step_ui_tour_directive),
      directiveMobile: t(I18nKeys.tutorial.prologue.step_ui_tour_directive_mobile),
      condition: () => false,
      message: {
        id: "ui_tour",
        title: t(I18nKeys.tutorial.prologue.step_ui_tour_title),
        text: t(I18nKeys.tutorial.prologue.step_ui_tour_text),
        portrait: "logo_gemini",
        blocking: true,
      },
      messageText: (_manager, state) => {
        const tour = isTouchScreen()
          ? t(I18nKeys.tutorial.prologue.step_ui_tour_text_mobile)
          : t(I18nKeys.tutorial.prologue.step_ui_tour_text);
        // Nothing teaches Pause where the rules forbid it.
        return state.settings.allowTacticalPause === false
          ? tour
          : `${t(I18nKeys.tutorial.prologue.step_ui_tour_pause)} ${tour}`;
      },
      pausedByDesign: true,
      completesOnDismiss: true,
      inputGate: { allowedActions: [] },
      forceDisplay: true,
    },
    {
      id: "engagement_ignore",
      directive: t(I18nKeys.tutorial.prologue.step_engagement_ignore_directive),
      directiveMobile: t(I18nKeys.tutorial.prologue.step_engagement_ignore_directive_mobile),
      reminder: t(I18nKeys.tutorial.prologue.step_engagement_ignore_reminder),
      reminderMobile: t(I18nKeys.tutorial.prologue.step_engagement_ignore_reminder_mobile),
      isAskedOrder: (command) => command.type === CommandType.SET_ENGAGEMENT && command.mode === "IGNORE",
      menuPath: ["ACTION_SELECT", "MODE_SELECT", "UNIT_SELECT"],
      highlightTarget: menuItem(2),
      dynamicHighlight: (_state, menuState) => {
        if (menuState === "MODE_SELECT") return menuItem(2);
        if (menuState === "UNIT_SELECT") return menuItem(1);
        return menuItem(2);
      },
      condition: (state, manager) => manager.checkEngagementIgnore(state),
      requiresAction: true,
      pausedByDesign: true,
      message: {
        id: "first_command",
        title: t(I18nKeys.tutorial.prologue.step_engagement_ignore_title),
        text: t(I18nKeys.tutorial.prologue.step_engagement_ignore_text),
        portrait: "logo_gemini",
        blocking: true,
      },
      inputGate: { allowedActions: ["SET_ENGAGEMENT", "SELECT_UNIT"] }
    },
    {
      id: "resume",
      directive: t(I18nKeys.tutorial.prologue.step_resume_directive),
      directiveMobile: t(I18nKeys.tutorial.prologue.step_resume_directive_mobile),
      directiveWhileRunning: t(I18nKeys.tutorial.prologue.step_resume_watch),
      directiveAlienDead: t(I18nKeys.tutorial.prologue.step_resume_only),
      directiveAlienDeadMobile: t(I18nKeys.tutorial.prologue.step_resume_only_mobile),
      reminder: t(I18nKeys.tutorial.prologue.step_resume_reminder),
      reminderMobile: t(I18nKeys.tutorial.prologue.step_resume_reminder_mobile),
      condition: (state, manager) => manager.checkRanAfterResume(state),
      dynamicHighlight: (state) => state.settings.isPaused ? { selector: "#btn-pause-toggle" } : null,
      requiresAction: true,
      inputGate: { allowedActions: ["TOGGLE_PAUSE"] }
    },
    {
      id: "engagement_engage",
      directive: t(I18nKeys.tutorial.prologue.step_engagement_engage_directive),
      directiveMobile: t(I18nKeys.tutorial.prologue.step_engagement_engage_directive_mobile),
      reminder: t(I18nKeys.tutorial.prologue.step_engagement_engage_reminder),
      reminderMobile: t(I18nKeys.tutorial.prologue.step_engagement_engage_reminder_mobile),
      isAskedOrder: (command) => command.type === CommandType.SET_ENGAGEMENT && command.mode === "ENGAGE",
      menuPath: ["ACTION_SELECT", "MODE_SELECT", "UNIT_SELECT"],
      highlightTarget: menuItem(2),
      dynamicHighlight: (_state, menuState) => {
        if (menuState === "MODE_SELECT") return menuItem(1);
        if (menuState === "UNIT_SELECT") return menuItem(1);
        return menuItem(2);
      },
      condition: (state, manager) => manager.checkEngagementEngage(state) && manager.checkEnemyDied(state),
      requiresAction: true,
      inputGate: { allowedActions: ["SET_ENGAGEMENT", "SELECT_UNIT"] }
    },
    {
      id: "move",
      directive: t(I18nKeys.tutorial.prologue.step_move_directive),
      directiveMobile: t(I18nKeys.tutorial.prologue.step_move_directive_mobile),
      reminder: t(I18nKeys.tutorial.prologue.step_move_reminder),
      reminderMobile: t(I18nKeys.tutorial.prologue.step_move_reminder_mobile),
      isAskedOrder: (command, state) => command.type === CommandType.MOVE_TO && isAtObjective(state, command.target),
      menuPath: ["ACTION_SELECT", "ORDERS_SELECT", "TARGET_SELECT", "UNIT_SELECT"],
      condition: (state, manager) => manager.checkSentToObjectiveRoom(state),
      requiresAction: true,
      message: {
        id: "objective_sighted",
        title: t(I18nKeys.tutorial.prologue.step_move_title),
        text: t(I18nKeys.tutorial.prologue.step_move_text),
        portrait: "logo_gemini",
        blocking: true,
      },
      dynamicHighlight: (_state, menuState, selection) => {
        if (menuState === "ACTION_SELECT") return { selector: ".command-item[data-index='1']" };
        if (menuState === "ORDERS_SELECT") return { selector: ".command-item[data-index='1']" };
        if (menuState === "TARGET_SELECT") {
          return { cell: { x: 3, y: 2 } };
        }
        if (menuState === "UNIT_SELECT" && selection.pendingAction === "MOVE_TO") {
          return menuItem(1);
        }
        return null;
      },
      inputGate: { allowedActions: ["MOVE_TO", "SELECT_UNIT"] }
    },
    {
      id: "pickup",
      directive: t(I18nKeys.tutorial.prologue.step_pickup_directive),
      directiveMobile: t(I18nKeys.tutorial.prologue.step_pickup_directive_mobile),
      directiveUnderway: t(I18nKeys.tutorial.prologue.step_pickup_underway),
      reminder: t(I18nKeys.tutorial.prologue.step_pickup_reminder),
      reminderMobile: t(I18nKeys.tutorial.prologue.step_pickup_reminder_mobile),
      isAskedOrder: (command) => command.type === CommandType.PICKUP,
      menuPath: ["ACTION_SELECT", "TARGET_SELECT", "UNIT_SELECT"],
      highlightTarget: { cell: { x: 3, y: 2 } },
      condition: (state, manager) => manager.checkObjectiveCollected(state),
      dynamicHighlight: (_state, menuState) => {
        if (menuState === "ACTION_SELECT") return { selector: ".command-item[data-index='4']" };
        // "Collect Objective", then the asset: both are entry 1.
        if (menuState === "TARGET_SELECT" || menuState === "UNIT_SELECT") return menuItem(1);
        return null;
      },
      inputGate: { allowedActions: ["PICKUP", "SELECT_UNIT"] }
    },
    {
      id: "extract",
      directive: t(I18nKeys.tutorial.prologue.step_extract_directive),
      directiveMobile: t(I18nKeys.tutorial.prologue.step_extract_directive_mobile),
      directiveUnderway: t(I18nKeys.tutorial.prologue.step_extract_moving),
      directiveChanneling: t(I18nKeys.tutorial.prologue.step_extract_underway),
      reminder: t(I18nKeys.tutorial.prologue.step_extract_reminder),
      reminderMobile: t(I18nKeys.tutorial.prologue.step_extract_reminder_mobile),
      isAskedOrder: (command) => command.type === CommandType.EXTRACT,
      menuPath: ["ACTION_SELECT", "UNIT_SELECT"],
      highlightTarget: { cell: { x: 5, y: 1 } },
      dynamicHighlight: (_state, menuState) => {
        if (menuState === "ACTION_SELECT") return menuItem(5);
        if (menuState === "UNIT_SELECT") return menuItem(1);
        return null;
      },
      condition: (state) => state.status === "Won",
      message: {
        id: "objective_completed",
        title: t(I18nKeys.tutorial.prologue.step_extract_title),
        text: t(I18nKeys.tutorial.prologue.step_extract_text),
        portrait: "logo_gemini",
        blocking: true,
      },
      messageText: (manager) =>
        [t(I18nKeys.tutorial.prologue.step_extract_text), manager.lossReminder()].join(" ").trim(),
      inputGate: { allowedActions: ["EXTRACT", "SELECT_UNIT"] }
    }
  ];

  return _cachedSteps;
}
