// @vitest-environment jsdom
/**
 * Number keys pressed while deploying moved the command menu, which is not on
 * screen then, so the mission opened in a submenu (voidlock-6g90t).
 */
import { describe, it, expect, afterEach } from "vitest";
import {
  newApp,
  closeApp,
  click,
  press,
  expectOn,
  simulation,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import type { GameState } from "@src/shared/types";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

function missionState(status: "Deployment" | "Playing"): GameState {
  return {
    t: 0,
    seed: 1,
    status,
    map: { width: 6, height: 6, cells: [], spawnPoints: [], squadSpawns: [] },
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
    settings: { isPaused: status === "Deployment", timeScale: 1, targetTimeScale: 1 },
  } as Partial<GameState> as GameState;
}

function send(status: "Deployment" | "Playing") {
  const listen = simulation.calls.onStateUpdate.mock.calls.at(-1) as [
    (state: GameState) => void,
  ];
  listen[0](missionState(status));
}

describe("voidlock-6g90t: keys during deployment", () => {
  it("leaves the menu at the top for the start of the mission", async () => {
    app = await newApp();
    click("#btn-menu-custom");
    click("#btn-launch-mission");
    await expectOn(app, "mission");
    send("Deployment");

    press("1");
    press("2");
    send("Playing");

    expect(app.registry.menuController.menuState).toBe("ACTION_SELECT");
  });

  it("opens the menu once the mission runs", async () => {
    app = await newApp();
    click("#btn-menu-custom");
    click("#btn-launch-mission");
    await expectOn(app, "mission");
    send("Playing");

    press("1");

    expect(app.registry.menuController.menuState).toBe("ORDERS_SELECT");
  });
});
