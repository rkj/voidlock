// @vitest-environment jsdom
/**
 * A saved mission that is refused, or cannot be resumed, must not leave the
 * mission screen, or anything belonging to it, on display (voidlock-cwtuh).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  newApp,
  closeApp,
  reload,
  click,
  expectOn,
  modalCount,
  simulation,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import { ScreenManager } from "@src/renderer/ScreenManager";
import { GameClient } from "@src/client/GameClient";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

const saved = {
  config: { seed: 1, squadConfig: { soldiers: [], inventory: {} } },
  commandLog: [],
  targetTick: 0,
};

/** A reload in the middle of a custom mission. */
async function reloadInMission() {
  app = await newApp();
  click("#btn-menu-custom");
  click("#btn-launch-mission");
  await expectOn(app, "mission");
  await closeApp(app);
}

/** Every screen the next app shows, in order. */
function watchScreens() {
  return vi.spyOn(ScreenManager.prototype, "showEx");
}

const shown = (spy: ReturnType<typeof watchScreens>) =>
  spy.mock.calls.map(([params]) => params.id);

describe("voidlock-cwtuh: a resume that is refused", () => {
  let spy: ReturnType<typeof watchScreens>;
  afterEach(() => spy.mockRestore());

  it("goes to the main menu without showing a mission", async () => {
    await reloadInMission();
    simulation.persistedMission = null;
    spy = watchScreens();

    app = await reload();

    await expectOn(app, "main-menu");
    expect(shown(spy)).not.toContain("mission");
  });

  it("never shows the mission screen when the resume fails", async () => {
    await reloadInMission();
    simulation.persistedMission = saved;
    const build = vi.mocked(GameClient).getMockImplementation();
    vi.mocked(GameClient).mockImplementationOnce((...args) => {
      const client = build?.(...args);
      if (!client) throw new Error("No client");
      vi.mocked(client.init).mockImplementation(() => {
        throw new Error("Failed to generate map");
      });
      return client;
    });
    spy = watchScreens();

    app = await reload();

    await vi.waitFor(() => expect(modalCount()).toBe(1));
    expect(shown(spy)).not.toContain("mission");
    click(".modal-backdrop .primary-button");
    await expectOn(app, "main-menu");
  });

  it("shows the mission once a resume succeeds", async () => {
    await reloadInMission();
    simulation.persistedMission = saved;

    app = await reload();

    await expectOn(app, "mission");
  });
});
