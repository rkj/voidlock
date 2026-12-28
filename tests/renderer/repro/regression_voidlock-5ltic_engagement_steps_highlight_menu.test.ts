// @vitest-environment jsdom
/**
 * The two engagement steps of the tutorial pointed at "#command-menu", which
 * nothing has, so they highlighted nothing (voidlock-5ltic).
 */
import { describe, it, expect, afterEach } from "vitest";
import {
  newApp,
  closeApp,
  click,
  expectOn,
  simulation,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import { getPrologueSteps } from "@src/renderer/controllers/TutorialSteps";
import type { GameState } from "@src/shared/types";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

function sendPlaying() {
  const listen = simulation.calls.onStateUpdate.mock.calls.at(-1) as [
    (state: GameState) => void,
  ];
  listen[0]({
    t: 0,
    seed: 1,
    status: "Playing",
    map: { width: 6, height: 6, cells: [] },
    stats: { aliensKilled: 0, scrapGained: 0, threatLevel: 0 },
    units: [],
    enemies: [],
    objectives: [],
    loot: [],
    mines: [],
    turrets: [],
    visibleCells: [],
    discoveredCells: [],
    squadInventory: {},
    settings: { isPaused: false, timeScale: 1, targetTimeScale: 1 },
  } as unknown as GameState);
}

describe("voidlock-5ltic: the engagement steps", () => {
  it("highlight the Engagement entry of the command menu", async () => {
    app = await newApp();
    click("#btn-menu-custom");
    click("#btn-launch-mission");
    await expectOn(app, "mission");
    sendPlaying();

    const steps = getPrologueSteps().filter((step) =>
      step.id.startsWith("engagement_"),
    );
    expect(steps).toHaveLength(2);
    for (const step of steps) {
      app.registry.tutorialManager.clearHighlight();
      app.registry.tutorialManager.highlightElement(
        step.highlightTarget?.selector ?? "",
      );

      expect(
        document.querySelector(".command-menu .command-item[data-index='2']")
          ?.classList,
      ).toContain("tutorial-highlight");
    }
  });
});
