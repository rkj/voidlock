import type { GameClient } from "@src/client/GameClient";
import type { Command, GameState, Unit } from "@src/shared/types";
import { CommandType, MissionType, UnitState } from "@src/shared/types";
import { isTouchScreen } from "@src/renderer/utils/isTouchScreen";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import type { ScreenId } from "@src/renderer/ScreenManager";
import { Logger } from "@src/shared/Logger";
import { MathUtils } from "@src/shared/utils/MathUtils";
import type { Vector2 } from "@src/shared/types/geometry";
import type { CampaignManager } from "@src/renderer/campaign/CampaignManager";
import type { Renderer } from "@src/renderer/Renderer";
import { getPrologueSteps } from "./TutorialSteps";
import type { TutorialStep, AdvisorMessage, AdvisorAction } from "./TutorialSteps";
import { isReadyRoomTutorial } from "@src/renderer/controllers/tutorialStage";
export type { TutorialStep, AdvisorMessage, AdvisorAction };

export interface TutorialSelection {
  pendingAction: string | null;
  pendingItemId: string | null;
  pendingTargetId: string | null;
  pendingMode: string | null;
}

interface TutorialMenuController {
  menuState: string;
  selection: TutorialSelection;
  reset(): void;
}

export interface TutorialManagerConfig {
  gameClient: GameClient;
  campaignManager: CampaignManager;
  menuController: TutorialMenuController;
  onMessage: (msg: AdvisorMessage, onDismiss?: () => void) => void;
  getRenderer: () => Renderer | null;
  onRestart?: () => void;
}

/** How long a step waits for input before it says the same thing more plainly. */
const REMINDER_AFTER_MS = 20000;
const PAUSE_BUTTON = "#btn-pause-toggle";
/** Game time the resume step lets the player watch before it goes on. */
const RESUME_WATCH_MS = 2000;

/**
 * The engagement policy the player chose. A soldier that holds its own fire to
 * get away has not been ordered to (voidlock-5qwjj): what it keeps is theirs.
 */
function playersPolicy(unit: Unit): Unit["engagementPolicy"] | undefined {
  return unit.engagementPolicySource === "Autonomous"
    ? unit.heldPolicy?.policy
    : unit.engagementPolicy;
}

export class TutorialManager {
  private gameClient: GameClient;
  private campaignManager: CampaignManager;
  private menuController: TutorialMenuController;
  private onMessage: (msg: AdvisorMessage, onDismiss?: () => void) => void;
  private getRenderer: () => Renderer | null;
  private onRestart?: () => void;

  private isActive: boolean = false;
  private isPrologueActive: boolean = false;
  private currentStepIndex: number = -1;
  private completedSteps: Set<string> = new Set();
  /** Messages on screen or queued that hold the player. */
  private openMessages = 0;
  private isIntegrityFailure: boolean = false;

  private highlightedElementSelector: string | null = null;
  private highlightedElement: HTMLElement | null = null;
  private highlightedCell: { x: number; y: number } | null = null;
  private cellHighlightEl: HTMLElement | null = null;

  private initialPositions: Map<string, Vector2> = new Map();
  private hasMoved: boolean = false;
  private lastRescueCount: number = 0;
  /** Game time at which the resume step saw the game running. */
  private resumedAt: number | null = null;
  private reminderTimer: number | null = null;
  private isReminding: boolean = false;
  private timeoutTimer: number | null = null;
  private lastState: GameState | null = null;
  /** The last order given in this step: the one asked for, another, or none. */
  private order: "none" | "asked" | "other" = "none";
  /** The player gave the Move lesson's order. */
  private sentToObjective = false;
  private ignoringUnitIds: Set<string> = new Set();

  
  private get isBlockingMessageActive(): boolean {
    return this.openMessages > 0;
  }

  private get prologueSteps(): TutorialStep[] {
    return getPrologueSteps();
  }

  constructor(config: TutorialManagerConfig) {
    this.gameClient = config.gameClient;
    this.campaignManager = config.campaignManager;
    this.menuController = config.menuController;
    this.onMessage = config.onMessage;
    this.getRenderer = config.getRenderer;
    this.onRestart = config.onRestart;
  }
  public highlightElement(selector: string) {
    // A message covers the screen: there is nothing behind it to press.
    if (this.isBlockingMessageActive) return;
    if (this.highlightedElementSelector === selector && this.highlightedElement?.isConnected
        && this.highlightedElement.classList.contains("tutorial-highlight")) {
        return;
    }

    this.clearHighlight();
    this.highlightedElementSelector = selector;

    const apply = (attempts = 0) => {
        if (this.highlightedElementSelector !== selector || typeof document === "undefined") return;
        const matches = Array.from(document.querySelectorAll<HTMLElement>(selector));
        const el = matches.find((match) => match.getClientRects().length > 0) ?? matches[0];
        if (el) {
          el.classList.add("tutorial-highlight");
          el.classList.toggle("tutorial-point", this.isReminding);
          // On a phone the lower menu entries start out of view.
          el.scrollIntoView?.({ block: "nearest" });
          this.highlightedElement = el;
          Logger.debug(`Tutorial: Highlighting element ${selector}`);
        } else if (attempts < 20) {
            // Retry if not found (e.g. during render)
            setTimeout(() => apply(attempts + 1), 100);
        }
    };

    apply();
  }
  public highlightCell(x: number, y: number) {
    if (this.isBlockingMessageActive) return;
    if (this.highlightedCell?.x === x && this.highlightedCell.y === y) {
      this.updateCellHighlightPosition();
      this.keepBannerOffCell();
      return;
    }
    this.clearHighlight();
    this.highlightedCell = { x, y };

    if (!this.cellHighlightEl) {
      this.cellHighlightEl = document.createElement("div");
      this.cellHighlightEl.className = "tutorial-cell-highlight";
      document.body.appendChild(this.cellHighlightEl);
    }

    this.updateCellHighlightPosition();
    this.keepBannerOffCell();
    Logger.debug(`Tutorial: Highlighting cell ${x},${y}`);
  }

  public clearHighlight() {
    if (this.highlightedElement) {
      this.highlightedElement.classList.remove("tutorial-highlight", "tutorial-point");
      this.highlightedElement = null;
    }
    this.highlightedElementSelector = null;
    this.highlightedCell = null;
    if (this.cellHighlightEl) {
      this.cellHighlightEl.style.display = "none";
    }
    const banner = document.getElementById("tutorial-directive");
    if (banner) banner.style.top = "";
  }

  /** On a phone the banner lies over the top of the map: move it off the square. */
  private keepBannerOffCell() {
    const banner = document.getElementById("tutorial-directive");
    const map = document.getElementById("game-canvas")?.parentElement;
    if (!banner || !map || !this.cellHighlightEl) return;
    banner.style.top = "";
    const cell = this.cellHighlightEl.getBoundingClientRect();
    const box = banner.getBoundingClientRect();
    if (box.left < cell.right && cell.left < box.right && box.top < cell.bottom && cell.top < box.bottom) {
      banner.style.top = `${banner.offsetTop + map.getBoundingClientRect().bottom - 8 - box.bottom}px`;
    }
  }

  private updateCellHighlightPosition() {
    if (!this.highlightedCell || !this.cellHighlightEl) return;

    const renderer = this.getRenderer();
    if (!renderer) return;

    const pixelPos = renderer.getPixelCoordinates(this.highlightedCell.x, this.highlightedCell.y);
    const cellSize = renderer.cellSize;

    this.cellHighlightEl.style.display = "block";
    this.cellHighlightEl.style.left = `${pixelPos.x}px`;
    this.cellHighlightEl.style.top = `${pixelPos.y}px`;

    const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      const scaleX = rect.width / canvas.width;
      const scaleY = rect.height / canvas.height;
      this.cellHighlightEl.style.width = `${cellSize * scaleX}px`;
      this.cellHighlightEl.style.height = `${cellSize * scaleY}px`;
    }
  }

  public getCurrentStepId(): string | null {
    if (!this.isActive || this.currentStepIndex < 0 || this.currentStepIndex >= this.prologueSteps.length) {
        return null;
    }
    return this.prologueSteps[this.currentStepIndex].id;
  }

  public enable() {
    if (this.isActive) return;
    this.isActive = true;
    this.loadState();
    this.gameClient.addStateUpdateListener(this.onGameStateUpdate);
    window.addEventListener("keydown", this.onPlayerInput, true);
    window.addEventListener("pointerdown", this.onPlayerInput, true);
    Logger.info("TutorialManager enabled");
  }

  public disable() {
    if (!this.isActive) return;
    this.isActive = false;
    this.gameClient.removeStateUpdateListener(this.onGameStateUpdate);
    window.removeEventListener("keydown", this.onPlayerInput, true);
    window.removeEventListener("pointerdown", this.onPlayerInput, true);
    this.clearReminder();
    Logger.info("TutorialManager disabled");
  }

  public reset() {
    if (this.timeoutTimer !== null) {
      window.clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
    this.clearReminder();
    this.completedSteps.clear();
    this.openMessages = 0;
    this.hasMoved = false;
    this.initialPositions.clear();
    this.isPrologueActive = false;
    this.currentStepIndex = -1;
    this.resumedAt = null;
    this.isIntegrityFailure = false;
    this.clearState();
    this.clearDirective();
    this.clearHighlight();
  }

  private loadState() {
    try {
        const stored = localStorage.getItem("voidlock_tutorial_state");
        if (stored) {
            const data = JSON.parse(stored);
            if (Array.isArray(data)) {
                // Migration for old format
                this.completedSteps = new Set(data);
            } else {
                this.completedSteps = new Set(data.completedSteps || []);
                this.currentStepIndex = typeof data.currentStepIndex === "number" ? data.currentStepIndex : -1;
            }
        }
    } catch (e) {
        Logger.error("Failed to load tutorial state", e);
    }
  }

  private saveState() {
    try {
        localStorage.setItem("voidlock_tutorial_state", JSON.stringify({
            completedSteps: Array.from(this.completedSteps),
            currentStepIndex: this.currentStepIndex
        }));
    } catch (e) {
        Logger.error("Failed to save tutorial state", e);
    }
  }

  private clearState() {
    try {
        localStorage.removeItem("voidlock_tutorial_state");
    } catch (e) {
        Logger.error("Failed to clear tutorial state", e);
    }
  }

  public onScreenShow(id: ScreenId) {
    try {
        if (!this.isActive) return;
        Logger.info(`Tutorial: onScreenShow(${id}), isMission2=${this.isMission2Tutorial()}, isMission3=${this.isMission3Tutorial()}`);

        if (id === "campaign" && this.isMission3Tutorial()) {
          this.triggerEvent("sector_map_intro");
        }
        if (id === "equipment" && this.isMission3Tutorial()) {
          this.triggerEvent("squad_selection_intro");
        }
    } catch (e) {
        Logger.error(`Tutorial: Error in onScreenShow(${id})`, e);
    }
  }

  private isMission2Tutorial(): boolean {
    try {
        return isReadyRoomTutorial(this.campaignManager.getState());
    } catch (_e) {
        return false;
    }
  }

  private isMission3Tutorial(): boolean {
    try {
        const state = this.campaignManager.getState();
        return !!(state && state.history?.length === 2);
    } catch (_e) {
        return false;
    }
  }

  private onGameStateUpdate = (state: GameState) => {
    this.lastState = state;
    try {
        if (!this.isActive || this.isBlockingMessageActive) return;

        this.validateIntegrity(state);
        if (this.isIntegrityFailure) return;

        if (state.t % 160 === 0) {
            Logger.info(`Tutorial: onGameStateUpdate tick=${state.t}, step=${this.currentStepIndex}, active=${this.isActive}, blocking=${this.isBlockingMessageActive}`);
        }

        if (state.missionType !== MissionType.Prologue) {
            if (this.isPrologueActive) {
                this.isPrologueActive = false;
                this.clearDirective();
                this.clearHighlight();
            }
            return;
        }

        if (!this.isPrologueActive && state.status === "Playing") {
            this.isPrologueActive = true;
            this.lastRescueCount = state.stats.prologueRescues || 0;
            
            // Resume if we have a valid index, otherwise start at 0
            if (this.currentStepIndex < 0) {
                this.startPrologue(state);
            } else {
                this.enterStep(this.currentStepIndex, state);
            }
        }

        if (!this.isPrologueActive) return;

        // Handle Scripted Rescue Message
        const currentRescues = state.stats.prologueRescues || 0;
        if (currentRescues > this.lastRescueCount) {
            this.lastRescueCount = currentRescues;
            this.onMessage({
                id: `prologue_rescue_${currentRescues}`,
                text: t(I18nKeys.tutorial.prologue.rescue_text),
                portrait: "logo_gemini",
                duration: 4000,
            });
        }

        // Update cell highlight position if map panned/zoomed
        if (this.highlightedCell) {
          this.updateCellHighlightPosition();
        }

        // Re-apply element highlight if it was lost (e.g. after re-render)
        if (this.highlightedElementSelector) {
            this.highlightElement(this.highlightedElementSelector);
        }

        this.observeActions(state);

        // Check for forward-completion (Resilience)
        let latestMetIndex = -1;
        for (let i = this.currentStepIndex; i < this.prologueSteps.length; i++) {
            const step = this.prologueSteps[i];
            // A required action holds the tutorial only while the mission runs.
            const mustBeShown = !!(step.forceDisplay || (step.requiresAction && state.status === "Playing"));
            if (mustBeShown && i > this.currentStepIndex) {
                // We can complete the current step even if it must be shown,
                // but we can't jump OVER a future one.
                break;
            }
            if (step.condition(state, this)) {
                latestMetIndex = i;
            }
            if (mustBeShown) {
                // If the current step must be shown and it's NOT met, we stop scanning.
                if (latestMetIndex < i) break;
            }
        }

        if (latestMetIndex >= this.currentStepIndex) {
            Logger.info(`Tutorial: Forward-completing to step after index ${latestMetIndex} (${this.prologueSteps[latestMetIndex].id})`);
            
            // Advance steps until we've moved past the latest met condition
            while (this.currentStepIndex <= latestMetIndex) {
                const step = this.prologueSteps[this.currentStepIndex];
                if (step.onComplete) {
                    step.onComplete(this, state);
                }
                this.currentStepIndex++;
            }
            
            this.saveState();
            if (this.currentStepIndex < this.prologueSteps.length) {
                this.enterStep(this.currentStepIndex, state);
            } else {
                this.clearDirective();
                this.clearHighlight();
            }
            return;
        }

        // If no skip, keep the highlight and the banner true to what is on screen
        const currentStep = this.prologueSteps[this.currentStepIndex];
        if (currentStep) {
            this.updateDynamicHighlight(state, currentStep);
            this.showStepDirective(state, currentStep);
        }
    } catch (e) {
        Logger.error("Tutorial: Error in onGameStateUpdate", e);
    }
  };

  private validateIntegrity(state: GameState) {
    if (this.isIntegrityFailure || !this.isActive || !this.isPrologueActive) return;

    const allUnitsDead = state.units.length > 0 && state.units.every(u => u.state === "Dead");
    const isLost = state.status === "Lost" || allUnitsDead;

    if (isLost) {
        Logger.warn("Tutorial: Mission integrity failure detected.");
        this.isIntegrityFailure = true;
        this.announce({
            id: "tutorial_failed",
            title: t(I18nKeys.tutorial.prologue.failed_title),
            text: `${t(
                allUnitsDead
                    ? I18nKeys.tutorial.prologue.failed_reason_dead
                    : I18nKeys.tutorial.prologue.failed_reason_incomplete,
            )} ${t(I18nKeys.tutorial.prologue.failed_text)}`,
            portrait: "logo_gemini",
            blocking: true,
            actions: [
                {
                    label: t(I18nKeys.tutorial.prologue.restart_button),
                    onClick: () => this.restartTutorial()
                }
            ]
        });
    }
  }

  private restartTutorial() {
    Logger.info("Tutorial: Restarting tutorial mission.");
    this.isIntegrityFailure = false;
    this.reset();
    if (this.onRestart) {
        this.onRestart();
    } else {
        // Fallback: This should ideally be handled by onRestart callback from AppServiceRegistry
        Logger.warn("Tutorial: No onRestart callback provided.");
    }
  }

  private updateDynamicHighlight(state: GameState, step: TutorialStep) {
      if (this.isHeldByPause(state, step)) {
          this.highlightElement(PAUSE_BUTTON);
          return;
      }
      if (this.isWrongTurn(step)) {
          this.highlightElement(".command-item[data-index='0']");
          return;
      }
      // Pressing the order again would start it over.
      if (this.isUnderway(state)) {
          this.clearHighlight();
          return;
      }

      const target = step.dynamicHighlight?.(state, this.menuController.menuState, {
          pendingAction: this.menuController.selection.pendingAction,
          pendingItemId: this.menuController.selection.pendingItemId,
          pendingTargetId: this.menuController.selection.pendingTargetId,
          pendingMode: this.menuController.selection.pendingMode,
      }) ?? this.restingTarget(step);

      if (target?.selector) {
          this.highlightElement(target.selector);
      } else if (target?.cell) {
          this.highlightCell(target.cell.x, target.cell.y);
      } else if (this.highlightedElementSelector === PAUSE_BUTTON) {
          this.clearHighlight();
      }
  }

  private restingTarget(step: TutorialStep) {
      return step.desktopHighlightOnly && isTouchScreen() ? undefined : step.highlightTarget;
  }

  private isPaused(state: GameState): boolean {
      return state.settings.isPaused && state.settings.allowTacticalPause !== false;
  }

  /**
   * The mission is paused and the step needs it to run: there is nothing left
   * to order, so what the player has to do next is resume.
   */
  private isHeldByPause(state: GameState, step: TutorialStep): boolean {
      if (!this.isPaused(state) || state.status !== "Playing") return false;
      // The pause step ends with the pause, the tour is read while paused, and
      // the resume step says it itself.
      if (step.id === "pause" || step.completesOnDismiss || step.directiveWhileRunning) return false;
      if (!step.reminder) return true;
      // Part-way through a menu the player is still giving an order.
      return this.menuController.menuState === "ACTION_SELECT" && this.order === "asked";
  }

  /** The player is in a menu the order asked for does not go through. */
  private isWrongTurn(step: TutorialStep): boolean {
      return !!step.menuPath && !(step.menuPath as string[]).includes(this.menuController.menuState);
  }

  /**
   * The order asked for is being carried out: there is nothing to press. It
   * counts as well when the player gave it before the step began.
   */
  private isUnderway(state: GameState): boolean {
      if (this.isPaused(state) || this.menuController.menuState !== "ACTION_SELECT") return false;
      const step = this.prologueSteps[this.currentStepIndex];
      return state.units.some(u => {
          if (u.state === UnitState.Idle || u.state === UnitState.Dead) return false;
          return this.order === "asked" || u.state === UnitState.Channeling
              || (!!u.activeCommand && !!step?.isAskedOrder?.(u.activeCommand, state));
      });
  }

  /**
   * Whether a target picked for an order may be used. The Move lesson takes
   * only its own square; another one is refused and no order is sent.
   */
  public lessonTarget(): Vector2 | undefined {
      const step = this.prologueSteps[this.currentStepIndex];
      if (!this.isPrologueActive || step?.id !== "move") return undefined;
      return this.lastState?.objectives.find(o => o.id === "prologue-disk" || o.kind === "Recover")?.targetCell;
  }

  /** The Move lesson takes its own square only (voidlock-bz6o4). */
  public acceptsTarget(command: CommandType, cell: Vector2): boolean {
      const step = this.prologueSteps[this.currentStepIndex];
      const target = this.lessonTarget();
      if (!step || !target || !this.lastState || command !== CommandType.MOVE_TO) return true;
      if (target.x === cell.x && target.y === cell.y) return true;
      this.order = "other";
      this.showStepDirective(this.lastState, step);
      return false;
  }

  /** What leaving an asset behind costs under the campaign's rules. */
  public lossReminder(): string {
      const rule = this.campaignManager.getState()?.rules?.deathRule;
      if (!rule) return "";
      return t({
          Simulation: I18nKeys.tutorial.prologue.step_extract_loss_simulation,
          Clone: I18nKeys.tutorial.prologue.step_extract_loss_clone,
          Iron: I18nKeys.tutorial.prologue.step_extract_loss_iron,
      }[rule]);
  }

  /** Told about every order the player gives, to say when it was not the one asked for. */
  public noteOrder(command: Command) {
      const step = this.prologueSteps[this.currentStepIndex];
      if (!this.isPrologueActive || !step?.isAskedOrder || !this.lastState) return;
      this.order = step.isAskedOrder(command, this.lastState) ? "asked" : "other";
      if (step.id === "move" && this.order === "asked") this.sentToObjective = true;
      if (this.order === "asked" && step.reminder) {
          this.isReminding = false;
          this.highlightedElement?.classList.remove("tutorial-point");
          this.armReminder();
      }
  }

  private showStepDirective(state: GameState, step: TutorialStep) {
      const isMobile = isTouchScreen();
      const pick = (plain: string, mobile?: string) => (isMobile && mobile ? mobile : plain);
      const resumeHint = pick(
          t(I18nKeys.tutorial.prologue.step_resume_hint),
          t(I18nKeys.tutorial.prologue.step_resume_hint_mobile),
      );
      if (step.directiveWhileRunning && !this.isPaused(state)) {
          this.showDirective(step.directiveWhileRunning);
          return;
      }
      const directive = step.directiveAlienDead && this.checkEnemyDied(state)
          ? pick(step.directiveAlienDead, step.directiveAlienDeadMobile)
          : pick(step.directive, step.directiveMobile);
      const underway = this.isUnderway(state);
      const channeling = state.units.some(u => u.state === UnitState.Channeling);
      const underwayText = (channeling && step.directiveChanneling) || step.directiveUnderway;
      let text = underway && underwayText
          ? underwayText
          : this.isReminding && step.reminder && !underway
              ? pick(step.reminder, step.reminderMobile)
              : directive;
      if (this.isWrongTurn(step)) {
          text = `${pick(
              t(I18nKeys.tutorial.prologue.step_wrong_menu),
              t(I18nKeys.tutorial.prologue.step_wrong_menu_mobile),
          )} ${text}`;
      } else if (this.order === "other") {
          text = `${t(I18nKeys.tutorial.prologue.step_wrong_order)} ${text}`;
      }
      // A stray pause in any other step: say how to get out of it.
      if (this.isPaused(state) && !step.pausedByDesign && !step.directiveWhileRunning) {
          text = `${text} ${resumeHint}`;
      }
      this.showDirective(text);
  }

  private onPlayerInput = () => {
      if (!this.isReminding && this.reminderTimer !== null) this.armReminder();
  };

  /** Restarts the wait for the player's input on the current step. */
  private armReminder() {
      if (this.reminderTimer !== null) window.clearTimeout(this.reminderTimer);
      this.reminderTimer = window.setTimeout(() => this.remind(), REMINDER_AFTER_MS);
  }

  private remind() {
      // A message on screen is waiting to be read; count from when it is closed.
      if (this.isBlockingMessageActive) {
          this.armReminder();
          return;
      }
      this.reminderTimer = null;
      const step = this.prologueSteps[this.currentStepIndex];
      if (!this.isPrologueActive || !step?.reminder || !this.lastState) return;
      // The player is not the one being waited for.
      if (this.isUnderway(this.lastState)) {
          this.armReminder();
          return;
      }
      this.isReminding = true;
      this.highlightedElement?.classList.add("tutorial-point");
      this.showStepDirective(this.lastState, step);
  }

  private clearReminder() {
      if (this.reminderTimer !== null) window.clearTimeout(this.reminderTimer);
      this.reminderTimer = null;
      this.isReminding = false;
  }

  private startPrologue(state: GameState) {
      this.currentStepIndex = 0;
      this.saveState();
      this.enterStep(0, state);
  }

  private advanceStep(state: GameState) {
      if (this.timeoutTimer !== null) {
          window.clearTimeout(this.timeoutTimer);
          this.timeoutTimer = null;
      }

      const currentStep = this.prologueSteps[this.currentStepIndex];
      if (currentStep?.onComplete) {
          currentStep.onComplete(this, state);
      }
      
      this.currentStepIndex++;
      this.saveState();
      this.clearReminder();
      
      if (this.currentStepIndex < this.prologueSteps.length) {
          this.enterStep(this.currentStepIndex, state);
      } else {
          this.clearDirective();
          this.clearHighlight();
      }
  }

  /**
   * Moves a passive step on if what it waits for does not come. Nothing can
   * happen while a message or the player holds the game, so that time does
   * not count.
   */
  private armTimeout(step: TutorialStep, delay: number, entered: GameState) {
      this.timeoutTimer = window.setTimeout(() => {
          const state = this.lastState ?? entered;
          if (this.isBlockingMessageActive || this.isPaused(state)) {
              this.armTimeout(step, delay, entered);
              return;
          }
          Logger.info(`Tutorial: Step ${step.id} timed out after ${delay}ms. Advancing.`);
          this.advanceStep(state);
      }, delay);
  }

  private enterStep(index: number, state: GameState) {
      if (this.timeoutTimer !== null) {
          window.clearTimeout(this.timeoutTimer);
          this.timeoutTimer = null;
      }

      const step = this.prologueSteps[index];
      if (!step) return;

      this.clearReminder();
      this.order = "none";
      this.sentToObjective = false;
      // The banner names keys from the first menu, so the step starts there.
      if (step.reminder) this.menuController.reset();
      this.ignoringUnitIds.clear();
      this.resumedAt = null;
      this.observeActions(state);

      // Resilience: Skip if already met and not forced
      if (step.condition(state, this) && !step.forceDisplay) {
          Logger.info(`Tutorial: Step ${step.id} already met on enter, skipping.`);
          this.advanceStep(state);
          return;
      }

      Logger.info(`Entering Tutorial Step: ${step.id}`);

      if (step.timeoutMs) this.armTimeout(step, step.timeoutMs, state);
      
      this.showStepDirective(state, step);
      if (step.reminder) this.armReminder();

      const target = this.restingTarget(step);
      if (target) {
          if (target.selector) {
              this.highlightElement(target.selector);
          } else if (target.cell) {
              this.highlightCell(target.cell.x, target.cell.y);
          }
      } else {
          this.clearHighlight();
      }

      if (step.onEnter) {
          step.onEnter(this, state);
      }

      // Last: a message with no one to show it to closes at once.
      if (step.message) {
          const text = step.messageText?.(this, state) ?? step.message.text;
          this.announce({ ...step.message, text }, () => {
              if (step.completesOnDismiss && this.getCurrentStepId() === step.id) {
                  this.advanceStep(this.lastState ?? state);
              }
          });
      }
  }

  public captureInitialPositions(state: GameState) {
    this.initialPositions.clear();
    for (const unit of state.units) {
        this.initialPositions.set(unit.id, { x: unit.pos.x, y: unit.pos.y });
    }
    this.hasMoved = false;
  }

  /** Shows a message of the tutorial's own, and holds the tutorial while it is up. */
  public announce(message: AdvisorMessage, onClosed?: () => void) {
      if (message.blocking) {
          this.openMessages++;
          this.clearDirective();
          this.clearHighlight();
      }
      this.onMessage(message, () => {
          if (message.blocking) this.openMessages--;
          onClosed?.();
      });
  }

  private showDirective(text: string) {
      if (this.isBlockingMessageActive) return;
      const el = document.getElementById("tutorial-directive");
      const textEl = document.getElementById("tutorial-directive-text");
      if (el && textEl) {
          textEl.textContent = text;
          el.classList.add("active");
      }
  }

  private clearDirective() {
      const el = document.getElementById("tutorial-directive");
      if (el) {
          el.classList.remove("active");
      }
  }

  public isActionAllowed(action: string): boolean {
    if (!this.isActive || !this.isPrologueActive) return true;
    
    // Always allow basic UI interactions and time control
    if (action === "TOGGLE_PAUSE" || action === "SELECT_UNIT") return true;

    if (this.isProloguePassiveStep()) return false;
    const currentStep = this.prologueSteps[this.currentStepIndex];
    if (!currentStep?.inputGate) return true;
    return currentStep.inputGate.allowedActions.includes(action);
  }

  public isProloguePassiveStep(): boolean {
    if (!this.isActive || !this.isPrologueActive) return false;
    const currentStep = this.prologueSteps[this.currentStepIndex];
    // A step is passive if it has an empty allowedActions list
    return !!(currentStep?.inputGate?.allowedActions.length === 0);
  }

  // Condition Helpers

  public checkUnitMovedFromStart(state: GameState): boolean {
    if (this.hasMoved) return true;

    for (const unit of state.units) {
        if (!this.initialPositions.has(unit.id)) {
            this.initialPositions.set(unit.id, { x: unit.pos.x, y: unit.pos.y });
            Logger.info(`Tutorial: Captured initial position for ${unit.id}: ${unit.pos.x.toFixed(2)},${unit.pos.y.toFixed(2)}`);
        }
    }

    for (const unit of state.units) {
        const startPos = this.initialPositions.get(unit.id);
        if (startPos) {
            const dist = MathUtils.getDistance(startPos, unit.pos);
            if (state.t % 1000 === 0) {
                Logger.info(`Tutorial: Unit ${unit.id} at ${unit.pos.x.toFixed(2)},${unit.pos.y.toFixed(2)}, dist: ${dist.toFixed(2)}`);
            }
            if (dist >= 2) {
                this.hasMoved = true;
                Logger.info(`Tutorial: Unit ${unit.id} moved 2 units. Advancing.`);
                return true;
            }
        }
    }
    return false;
  }

  /** The game has run for two seconds of game time since it was last paused. */
  public checkRanAfterResume(state: GameState): boolean {
      if (this.isPaused(state)) {
          this.resumedAt = null;
          return false;
      }
      this.resumedAt ??= state.t;
      // With the alien dead there is nothing to watch.
      return this.checkEnemyDied(state) || state.t - this.resumedAt >= RESUME_WATCH_MS;
  }

  private observeActions(state: GameState) {
    for (const unit of state.units) {
      if (playersPolicy(unit) === "IGNORE") this.ignoringUnitIds.add(unit.id);
    }
  }

  public checkPauseToggled(state: GameState): boolean {
      // Nothing to teach when the campaign rules forbid pausing.
      if (state.settings.allowTacticalPause === false) return true;
      // A mission already paused when the step begins shows the lesson is learned.
      // A message holds the game itself, which is not the player's pause.
      return !this.isBlockingMessageActive && state.settings.isPaused
          && (this.gameClient.getIsPaused?.() ?? true);
  }

  public checkDoorOpened(state: GameState): boolean {
      return (state.map.doors ?? []).some(d => d.state === "Open" || d.state === "Destroyed");
  }

  public checkEnemyTookDamage(state: GameState): boolean {
      return state.enemies.some(e => e.hp < e.maxHp || e.state === "Dead") || (state.stats.aliensKilled > 0);
  }

  public checkEngagementIgnore(state: GameState): boolean {
      return state.units.some(u => playersPolicy(u) === "IGNORE");
  }

  public checkEngagementEngage(state: GameState): boolean {
      // Units engage by default, so ask one that was told to ignore. A squad
      // with none, as after a restart of the mission, has nothing to undo.
      const ignored = state.units.filter(u => this.ignoringUnitIds.has(u.id) && u.state !== "Dead");
      const candidates = ignored.length > 0 ? ignored : state.units;
      return candidates.some(u => playersPolicy(u) === "ENGAGE");
  }

  public checkEnemyDied(state: GameState): boolean {
      return state.stats.aliensKilled > 0;
  }

  public checkReachedObjectiveRoom(state: GameState): boolean {
      const obj = state.objectives.find(o => o.id === "prologue-disk" || o.kind === "Recover");
      const targetCell = obj?.targetCell;
      if (!targetCell) return false;
      // In the cell itself: one diagonally past it is still behind a door.
      return state.units.some(u =>
          Math.floor(u.pos.x) === targetCell.x && Math.floor(u.pos.y) === targetCell.y);
  }

  /** The soldier is there because it was sent: it may wander in by itself. */
  public checkSentToObjectiveRoom(state: GameState): boolean {
      return this.sentToObjective && this.checkReachedObjectiveRoom(state);
  }

  public checkObjectiveCollected(state: GameState): boolean {
      // In prologue, unit needs to be carrying the disk to advance to Step 9 (Extract)
      const obj = state.objectives.find(o => o.id === "prologue-disk" || o.kind === "Recover");
      return !!(obj && state.units.some(u => u.carriedObjectiveId === obj.id));
  }

  public triggerEvent(eventId: string) {
    if (!this.isActive) return;

    if (eventId === "ready_room_intro") {
      if (this.completedSteps.has("ready_room_intro")) return;
      
      this.onMessage({
        id: "ready_room_intro",
        title: t(I18nKeys.tutorial.events.ready_room_title),
        text: t(I18nKeys.tutorial.events.ready_room_text),
        portrait: "logo_gemini",
        blocking: true,
      });

      this.completedSteps.add("ready_room_intro");
      this.saveState();
    }

    if (eventId === "sector_map_intro") {
      if (this.completedSteps.has("sector_map_intro")) return;
      
      this.onMessage({
        id: "sector_map_intro",
        title: t(I18nKeys.tutorial.events.sector_map_title),
        text: t(I18nKeys.tutorial.events.sector_map_text),
        portrait: "logo_gemini",
        blocking: true,
      });

      this.completedSteps.add("sector_map_intro");
      this.saveState();
    }

    if (eventId === "squad_selection_intro") {
      if (
        this.completedSteps.has("squad_selection_intro") ||
        this.campaignManager.getState()?.rules.skipPrologue
      ) return;
      
      this.onMessage({
        id: "squad_selection_intro",
        title: t(I18nKeys.tutorial.events.squad_selection_title),
        text: t(I18nKeys.tutorial.events.squad_selection_text),
        portrait: "logo_gemini",
        blocking: true,
      });

      this.completedSteps.add("squad_selection_intro");
      this.saveState();
    }
  }
}
