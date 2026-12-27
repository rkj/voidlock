// @vitest-environment jsdom
/**
 * A new campaign resumed the previous prologue's tutorial step, because only
 * "Restart Tutorial" ever reset the saved progress (voidlock-qn8ch).
 */
import { describe, it, expect, afterEach } from "vitest";
import {
  newApp,
  reload,
  closeApp,
  click,
  nav,
  expectOn,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";

const STATE = "voidlock_tutorial_state";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

function startFromWizard() {
  nav(app).switchScreen("campaign", true);
  const start = Array.from(
    document.querySelectorAll<HTMLButtonElement>("#screen-campaign button"),
  ).find((button) => button.textContent === "Finalize Authorization");
  if (!start) {
    throw new Error(
      `No start button among: ${Array.from(document.querySelectorAll("#screen-campaign button"), (b) => b.textContent).join(" | ")}`,
    );
  }
  start.click();
}

describe("voidlock-qn8ch: tutorial progress and a new campaign", () => {
  it("starts the tutorial from the beginning", async () => {
    app = await newApp();
    localStorage.setItem(
      STATE,
      JSON.stringify({ completedSteps: ["ready_room_intro"], currentStepIndex: 3 }),
    );
    await closeApp(app);
    app = await reload();

    startFromWizard();
    await expectOn(app, "equipment");

    expect(localStorage.getItem(STATE)).toBeNull();
    expect(Reflect.get(app.registry.tutorialManager, "currentStepIndex")).toBe(-1);
  });

  it("forgets a prologue left part way in the same session", async () => {
    app = await newApp();
    Reflect.set(app.registry.tutorialManager, "isPrologueActive", true);
    Reflect.set(app.registry.tutorialManager, "currentStepIndex", 3);

    startFromWizard();
    await expectOn(app, "equipment");

    expect(Reflect.get(app.registry.tutorialManager, "isPrologueActive")).toBe(false);
    expect(Reflect.get(app.registry.tutorialManager, "currentStepIndex")).toBe(-1);
  });

  it("keeps the progress of the campaign being continued", async () => {
    app = await newApp();
    startFromWizard();
    await expectOn(app, "equipment");
    const saved = JSON.stringify({ completedSteps: [], currentStepIndex: 3 });
    localStorage.setItem(STATE, saved);
    await closeApp(app);

    app = await reload();
    nav(app).switchScreen("main-menu");
    click("#btn-menu-campaign");

    expect(localStorage.getItem(STATE)).toBe(saved);
  });
});
