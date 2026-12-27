// @vitest-environment jsdom
/**
 * A mission that cannot be started returns the player to where they launched
 * it from and says why (voidlock-i3vts).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  newApp,
  closeApp,
  reload,
  startCampaign,
  campaign,
  openNode,
  nav,
  click,
  expectOn,
  modalCount,
  simulation,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

const modalText = () => document.querySelector(".modal-backdrop")?.textContent ?? "";

/** The Ready Room of a campaign mission. */
async function readyRoom() {
  app = await newApp();
  startCampaign(app);
  nav(app).switchScreen("campaign", true);
  nav(app).onCampaignNodeSelect(openNode(app));
  await expectOn(app, "equipment");
}

function failingStart() {
  vi.mocked(app.registry.gameClient.init).mockImplementation(() => {
    throw new Error("Failed to generate map");
  });
}

describe("voidlock-i3vts: a failed mission start leaves a usable screen", () => {
  it("goes back to the Ready Room and says why", async () => {
    await readyRoom();
    failingStart();

    click("#btn-launch-mission");

    await vi.waitFor(() => expect(modalCount()).toBe(1));
    expect(modalText()).toContain("could not be started");
    expect(modalText()).toContain("Failed to generate map");
    click(".modal-backdrop .primary-button");
    await expectOn(app, "equipment");
    expect(campaign(app).history).toHaveLength(0);

    // The screen still works: a second try reaches the mission.
    vi.mocked(app.registry.gameClient.init).mockReset();
    click("#btn-launch-mission");
    await expectOn(app, "mission");
  });

  it("forgets a saved mission that cannot be resumed and says so", async () => {
    await readyRoom();
    await closeApp(app);
    app = await reload();
    simulation.persistedMission = {
      config: { seed: 1, squadConfig: { soldiers: [], inventory: {} } },
      commandLog: [],
      targetTick: 0,
    };
    failingStart();

    nav(app).handleExternalScreenChange("mission");

    await vi.waitFor(() => expect(modalCount()).toBe(1));
    expect(modalText()).toContain("could not be started");
    expect(app.registry.gameClient.clearMissionData).toHaveBeenCalled();
  });

  it("returns when the worker fails to start", async () => {
    await readyRoom();
    click("#btn-launch-mission");
    await expectOn(app, "mission");

    const config = vi.mocked(app.registry.gameClient.init).mock.calls.at(-1)?.[0];
    config?.onStartFailure?.("Uncaught Error: no engine");

    await vi.waitFor(() => expect(modalCount()).toBe(1));
    expect(modalText()).toContain("Uncaught Error: no engine");
    click(".modal-backdrop .primary-button");
    await expectOn(app, "equipment");
    expect(campaign(app).history).toHaveLength(0);
  });
});
