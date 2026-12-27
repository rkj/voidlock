// @vitest-environment jsdom
/**
 * A simulation error ends the mission without a result: nobody is lost and the
 * campaign does not move (voidlock-p9v96).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  newApp,
  closeApp,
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
import type { GameState } from "@src/shared/types";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

describe("voidlock-p9v96: a simulation error is not a defeat", () => {
  it("returns to the Ready Room with the campaign untouched", async () => {
    app = await newApp();
    startCampaign(app);
    nav(app).switchScreen("campaign", true);
    const node = openNode(app);
    nav(app).onCampaignNodeSelect(node);
    await expectOn(app, "equipment");
    click("#btn-launch-mission");
    await expectOn(app, "mission");
    const before = structuredClone(campaign(app));

    const listener = vi.mocked(app.registry.gameClient.onStateUpdate).mock.calls.at(-1)?.[0];
    listener?.({ t: 160, status: "Error", map: { width: 8, height: 8, cells: [] } } as Partial<GameState> as GameState);

    await vi.waitFor(() => expect(modalCount()).toBe(1));
    expect(document.querySelector(".modal-backdrop")?.textContent).toContain("does not count");
    click(".modal-backdrop .primary-button");
    await expectOn(app, "equipment");
    expect(document.querySelector(".game-over-summary")).toBeNull();
    expect(campaign(app).history).toEqual(before.history);
    expect(campaign(app).roster.map((s) => s.status)).toEqual(before.roster.map((s) => s.status));
    expect(node.status).toBe("Accessible");
    expect(simulation.calls.stop).toHaveBeenCalled();
  });
});
