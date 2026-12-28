// @vitest-environment jsdom
/**
 * The pause step greyed out the very button it was about and left a player who
 * did not press Space with nothing that looked usable (voidlock-e95ef).
 */
import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { TutorialManager } from "@src/renderer/controllers/TutorialManager";
import type { TutorialManagerConfig } from "@src/renderer/controllers/TutorialManager";
import { getPrologueSteps } from "@src/renderer/controllers/TutorialSteps";
import {
  CommandType,
  MissionType,
  type Command,
  type GameState,
} from "@src/shared/types";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

const prologue = I18nKeys.tutorial.prologue;
let manager: TutorialManager;
let update: (state: GameState) => void;
let state: GameState;

const banner = () =>
  document.getElementById("tutorial-directive-text")?.textContent;
const marked = () => document.querySelector(".tutorial-highlight")?.id;
const pointed = () => document.querySelector(".tutorial-point")?.id;

const menu = { menuState: "ACTION_SELECT", selection: {}, reset: vi.fn() };

/** A new manager, resumed at a step of the prologue. */
function atStep(id: string, { paused = false } = {}) {
  manager.disable();
  localStorage.setItem(
    "voidlock_tutorial_state",
    JSON.stringify({
      currentStepIndex: getPrologueSteps().findIndex((s) => s.id === id),
    }),
  );
  menu.menuState = "ACTION_SELECT";
  menu.reset.mockClear();
  state.settings.isPaused = paused;
  manager = build();
  manager.enable();
  update(state);
}

const build = () =>
  new TutorialManager({
    gameClient: {
      addStateUpdateListener: (cb: (s: GameState) => void) => (update = cb),
      removeStateUpdateListener: vi.fn(),
    },
    campaignManager: { getState: () => null },
    menuController: menu,
    onMessage: (_message: unknown, onDismiss?: () => void) => onDismiss?.(),
    getRenderer: () => null,
  } as unknown as TutorialManagerConfig);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  document.body.innerHTML = `
    <div id="tutorial-directive"><span id="tutorial-directive-text"></span></div>
    <button id="btn-pause-toggle">Pause</button>`;
  state = {
    t: 0,
    status: "Playing",
    missionType: MissionType.Prologue,
    map: { width: 6, height: 6, cells: [], doors: [] },
    stats: { aliensKilled: 0, threatLevel: 0, prologueRescues: 0 },
    units: [],
    enemies: [],
    objectives: [],
    settings: { isPaused: false, allowTacticalPause: true },
  } as unknown as GameState;
  manager = build();
  localStorage.setItem(
    "voidlock_tutorial_state",
    JSON.stringify({
      currentStepIndex: getPrologueSteps().findIndex((s) => s.id === "pause"),
    }),
  );
  manager.enable();
  update(state);
});

afterEach(() => {
  manager.disable();
  vi.useRealTimers();
});

describe("voidlock-e95ef: the pause step", () => {
  it("highlights the Pause button it asks for", () => {
    expect(manager.getCurrentStepId()).toBe("pause");
    expect(marked()).toBe("btn-pause-toggle");
    expect(banner()).toBe(t(prologue.step_pause_directive));
  });

  it("says it more plainly and points after 20 s without input", () => {
    vi.advanceTimersByTime(19000);
    expect(pointed()).toBeUndefined();

    vi.advanceTimersByTime(1000);
    update(state);

    expect(banner()).toBe(t(prologue.step_pause_reminder));
    expect(pointed()).toBe("btn-pause-toggle");
  });

  it("counts the 20 s from the last input", () => {
    vi.advanceTimersByTime(15000);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "1" }));
    vi.advanceTimersByTime(15000);

    expect(banner()).toBe(t(prologue.step_pause_directive));
  });

  it("never asks a paused mission to pause: the step is already done", () => {
    atStep("pause", { paused: true });

    expect(manager.getCurrentStepId()).toBe("doors");
    expect(banner()).not.toContain(t(prologue.step_pause_directive));
  });

  it("tells a player left paused after the step how to go on", () => {
    state.settings.isPaused = true;
    update(state);
    update(state);

    expect(manager.getCurrentStepId()).toBe("doors");
    expect(banner()).toContain(t(prologue.step_resume_hint));
    expect(marked()).toBe("btn-pause-toggle");

    state.settings.isPaused = false;
    update(state);
    expect(banner()).toBe(t(prologue.step_doors_directive));
    expect(marked()).toBeUndefined();
  });

  it("asks for a resume once the order asked for waits for the paused mission", () => {
    atStep("pickup", { paused: true });
    // Nothing ordered yet: the order is still what the banner asks for.
    expect(banner()).toBe(t(prologue.step_pickup_directive));

    manager.noteOrder({ type: CommandType.PICKUP } as Command);
    update(state);

    expect(banner()).toBe(
      `${t(prologue.step_pickup_directive)} ${t(prologue.step_resume_hint)}`,
    );
    expect(marked()).toBe("btn-pause-toggle");
  });

  it("says so when another order is given", () => {
    atStep("engagement_ignore");

    manager.noteOrder({
      type: CommandType.SET_ENGAGEMENT,
      mode: "ENGAGE",
    } as Command);
    update(state);

    expect(banner()).toBe(
      `${t(prologue.step_wrong_order)} ${t(prologue.step_engagement_ignore_directive)}`,
    );
  });

  it("points back out of a menu the order does not go through", () => {
    atStep("engagement_ignore");
    menu.menuState = "ORDERS_SELECT";
    update(state);

    expect(banner()).toBe(
      `${t(prologue.step_wrong_menu)} ${t(prologue.step_engagement_ignore_directive)}`,
    );
  });

  it("starts a step that names keys from the first menu", () => {
    atStep("engagement_ignore");

    expect(menu.reset).toHaveBeenCalled();
  });
});
