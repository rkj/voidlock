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
  UnitState,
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
const shown = () =>
  document.getElementById("tutorial-directive")?.classList.contains("active");
const marked = () => document.querySelector(".tutorial-highlight")?.id;
const pointed = () => document.querySelector(".tutorial-point")?.id;

const menu = { menuState: "ACTION_SELECT", selection: {}, reset: vi.fn() };

/** A new manager, resumed at a step of the prologue. */
function atStep(id: string, { paused = false } = {}) {
  manager.disable();
  // The manager it replaces leaves its mark behind.
  document
    .querySelector(".tutorial-highlight")
    ?.classList.remove("tutorial-highlight");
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

/** Set to leave the next message on screen, to be closed with `close`. */
let holdMessages = false;
let close: (() => void) | undefined;

const build = () =>
  new TutorialManager({
    gameClient: {
      addStateUpdateListener: (cb: (s: GameState) => void) => (update = cb),
      removeStateUpdateListener: vi.fn(),
    },
    campaignManager: { getState: () => null },
    menuController: menu,
    onMessage: (_message: unknown, onDismiss?: () => void) => {
      if (holdMessages) close = onDismiss;
      else onDismiss?.();
    },
    getRenderer: () => null,
  } as unknown as TutorialManagerConfig);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  holdMessages = false;
  document.body.innerHTML = `
    <div id="tutorial-directive"><span id="tutorial-directive-text"></span></div>
    <button id="btn-pause-toggle">Pause</button>
    <button id="entry-4" class="command-item" data-index="4">4. Pickup</button>`;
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

    expect(manager.getCurrentStepId()).toBe("engagement_ignore");
    expect(banner()).not.toContain(t(prologue.step_pause_directive));
  });

  it("tells a player left paused on a step the game plays how to go on", () => {
    atStep("doors", { paused: true });
    expect(banner()).toContain(t(prologue.step_resume_hint));
    expect(marked()).toBe("btn-pause-toggle");

    state.settings.isPaused = false;
    update(state);
    expect(banner()).toBe(t(prologue.step_observe_directive));
    expect(marked()).toBeUndefined();
  });

  it("does not count paused time against a passive step", () => {
    atStep("doors", { paused: true });
    vi.advanceTimersByTime(60000);
    expect(manager.getCurrentStepId()).toBe("doors");

    state.settings.isPaused = false;
    update(state);
    vi.advanceTimersByTime(20000);
    expect(manager.getCurrentStepId()).toBe("combat");
  });

  it("keeps the mission paused for the tour and moves on when it is closed", () => {
    holdMessages = true;
    atStep("ui_tour", { paused: true });

    expect(manager.getCurrentStepId()).toBe("ui_tour");
    // Nothing is asked behind an open message.
    expect(shown()).toBe(false);

    holdMessages = false;
    close?.();
    expect(manager.getCurrentStepId()).toBe("engagement_ignore");
  });

  it("asks for a resume, then lets the player watch for two seconds", () => {
    atStep("resume", { paused: true });
    expect(banner()).toBe(t(prologue.step_resume_directive));
    expect(marked()).toBe("btn-pause-toggle");

    state.settings.isPaused = false;
    update(state);
    expect(banner()).toBe(t(prologue.step_resume_watch));
    state.t = 1999;
    update(state);
    expect(manager.getCurrentStepId()).toBe("resume");
    state.t = 2000;
    update(state);
    expect(manager.getCurrentStepId()).toBe("engagement_engage");
  });

  it("only says to resume when the alien is already dead", () => {
    state.stats.aliensKilled = 1;
    atStep("resume", { paused: true });
    expect(banner()).toBe(t(prologue.step_resume_only));

    // Nothing to watch: the step ends with the resume.
    state.settings.isPaused = false;
    update(state);
    expect(manager.getCurrentStepId()).not.toBe("resume");
  });

  it("counts the objective as reached only in its own cell", () => {
    state.objectives = [
      { id: "obj-main", kind: "Recover", targetCell: { x: 3, y: 2 } },
    ] as GameState["objectives"];
    state.units = [
      {
        id: "u1",
        state: UnitState.Idle,
        pos: { x: 2.5, y: 3.5 },
        engagementPolicy: "ENGAGE",
      },
    ] as GameState["units"];
    atStep("move");
    manager.noteOrder({ type: CommandType.MOVE_TO, unitIds: ["u1"], target: { x: 3.5, y: 2.5 } } as Command);
    state.units[0].pos = { x: 3.5, y: 3.2 };
    update(state);
    expect(manager.getCurrentStepId()).toBe("move");

    state.units[0].pos = { x: 3.5, y: 2.5 };
    update(state);
    expect(manager.getCurrentStepId()).toBe("pickup");
  });

  it("does not point at an order again while it is being carried out", () => {
    atStep("pickup");
    expect(marked()).toBe("entry-4");
    state.units = [
      {
        id: "u1",
        state: UnitState.Moving,
        pos: { x: 0, y: 0 },
        engagementPolicy: "ENGAGE",
      },
    ] as GameState["units"];

    manager.noteOrder({ type: CommandType.PICKUP } as Command);
    update(state);
    expect(marked()).toBeUndefined();
    vi.advanceTimersByTime(25000);
    // The banner says what is going on, not what to press (voidlock-1albp).
    expect(banner()).toBe(t(prologue.step_pickup_underway));

    // Stopped without the item: the player is needed again.
    state.units[0].state = UnitState.Idle;
    update(state);
    expect(marked()).toBe("entry-4");
    vi.advanceTimersByTime(20000);
    expect(banner()).toBe(t(prologue.step_pickup_reminder));
  });

  it("asks for a resume once the order asked for waits for the paused mission", () => {
    atStep("pickup", { paused: true });
    // Nothing ordered yet: the order is still what the banner asks for, and a
    // stray pause says how to get out of it (voidlock-7c2g6).
    expect(banner()).toBe(
      `${t(prologue.step_pickup_directive)} ${t(prologue.step_resume_hint)}`,
    );
    expect(marked()).toBe("entry-4");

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

describe("voidlock-qwhoi: an open message asks for nothing else", () => {
  it("hides the banner and the highlight until it is closed", () => {
    holdMessages = true;
    manager.announce({ id: "contact", title: "", text: "", portrait: "logo_gemini", blocking: true });
    expect(shown()).toBe(false);
    expect(marked()).toBeUndefined();

    update(state);
    vi.advanceTimersByTime(30000);
    expect(shown()).toBe(false);
    expect(marked()).toBeUndefined();

    holdMessages = false;
    close?.();
    update(state);
    expect(shown()).toBe(true);
    expect(banner()).toBe(t(prologue.step_pause_directive));
    expect(marked()).toBe("btn-pause-toggle");
  });
});

describe("voidlock-bz6o4: the Move lesson", () => {
  it("takes only the highlighted square", () => {
    state.objectives = [
      { id: "obj-main", kind: "Recover", targetCell: { x: 3, y: 2 } },
    ] as GameState["objectives"];
    atStep("move");

    expect(manager.acceptsTarget(CommandType.MOVE_TO, { x: 1, y: 1 })).toBe(false);
    expect(banner()).toContain(t(prologue.step_wrong_order));
    expect(manager.acceptsTarget(CommandType.MOVE_TO, { x: 3, y: 2 })).toBe(true);
    // Its square is listed with a number even unseen.
    expect(manager.lessonTarget()).toEqual({ x: 3, y: 2 });
  });
});

describe("voidlock-pf1qu: the extraction under way", () => {
  it("says to wait and reminds of nothing", () => {
    atStep("extract");
    state.units = [
      { id: "u1", state: UnitState.Channeling, pos: { x: 0, y: 0 }, engagementPolicy: "ENGAGE" },
    ] as GameState["units"];

    manager.noteOrder({ type: CommandType.EXTRACT } as Command);
    update(state);
    vi.advanceTimersByTime(25000);
    update(state);

    expect(banner()).toBe(t(prologue.step_extract_underway));
    expect(marked()).toBeUndefined();
  });
});

describe("voidlock-run3: the banners keep step with the mission", () => {
  const soldier = (unitState: UnitState) =>
    [{ id: "u1", state: unitState, pos: { x: 0, y: 0 }, engagementPolicy: "ENGAGE" }] as GameState["units"];

  it("says the asset is collecting while the pickup runs (voidlock-1albp)", () => {
    atStep("pickup");
    state.units = soldier(UnitState.Channeling);
    manager.noteOrder({ type: CommandType.PICKUP } as Command);
    update(state);
    expect(banner()).toBe(t(prologue.step_pickup_underway));
  });

  it("speaks of the bar only once it is there (voidlock-1albp)", () => {
    atStep("extract");
    state.units = soldier(UnitState.Moving);
    manager.noteOrder({ type: CommandType.EXTRACT } as Command);
    update(state);
    expect(banner()).toBe(t(prologue.step_extract_moving));

    state.units[0].state = UnitState.Channeling;
    update(state);
    expect(banner()).toBe(t(prologue.step_extract_underway));
  });

  it("says nothing of a pause the step asked for (voidlock-7c2g6)", () => {
    atStep("engagement_ignore", { paused: true });
    expect(banner()).toBe(t(prologue.step_engagement_ignore_directive));
  });

  it.each([
    [true, true],
    [false, false],
  ])("teaches Pause in the briefing only where there is one (voidlock-s4pu7)", (allowed, taught) => {
    state.settings.allowTacticalPause = allowed;
    const messageText = getPrologueSteps().find((s) => s.id === "ui_tour")!.messageText!;
    const text = messageText(manager, state);
    expect(text.startsWith(t(prologue.step_ui_tour_pause))).toBe(taught);
    expect(text).toContain(t(prologue.step_ui_tour_text));
  });

  it.each([
    ["Simulation", prologue.step_extract_loss_simulation],
    ["Clone", prologue.step_extract_loss_clone],
    ["Iron", prologue.step_extract_loss_iron],
  ])("states what leaving an asset costs under %s (voidlock-3vbnx)", (deathRule, key) => {
    const rules = new TutorialManager({
      campaignManager: { getState: () => ({ rules: { deathRule } }) },
    } as unknown as TutorialManagerConfig);
    const messageText = getPrologueSteps().find((s) => s.id === "extract")!.messageText!;
    expect(messageText(rules, state)).toBe(`${t(prologue.step_extract_text)} ${t(key)}`);
  });
});
