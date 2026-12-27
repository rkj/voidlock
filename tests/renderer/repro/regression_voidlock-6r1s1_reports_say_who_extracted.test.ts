// @vitest-environment jsdom
/**
 * A mission report says who got out: the campaign rule kills everyone who did
 * not (voidlock-6r1s1).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  newApp,
  closeApp,
  preparePage,
  startCampaign,
  campaign,
  openNode,
  nav,
  click,
  modalCount,
  simulation,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import type { GameState, Unit } from "@src/shared/types";
import { UnitState } from "@src/shared/types";

let app: GameApp;

function unit(id: string, state: UnitState, hp = 100): Partial<Unit> {
  return { id: id as Unit["id"], name: id, tacticalNumber: 1, state, hp, maxHp: 100, kills: 0 };
}

function missionState(status: "Playing" | "Lost", units: Partial<Unit>[]): GameState {
  return {
    t: 1000,
    seed: 1,
    status,
    stats: { aliensKilled: 0, scrapGained: 0, threatLevel: 0 },
    units,
    enemies: [],
    objectives: [],
    loot: [],
    mines: [],
    turrets: [],
    squadInventory: {},
    settings: { isPaused: false, timeScale: 1 },
  } as Partial<GameState> as GameState;
}

/** A campaign mission in progress with the first two soldiers of the roster. */
function startMission(rules?: { deathRule: "Simulation" }) {
  startCampaign(app);
  if (rules) Object.assign(campaign(app).rules, rules);
  const node = openNode(app);
  const [first, second] = campaign(app).roster;
  app.registry.missionSetupManager.currentCampaignNode = node;
  app.registry.missionSetupManager.currentSquad = {
    soldiers: [first, second].map((s) => ({ id: s.id, name: s.name, archetypeId: s.archetypeId })),
    inventory: {},
  };
  nav(app).switchScreen("mission", true);
  return { node, first: first.id, second: second.id };
}

const soldier = (id: string) => campaign(app).roster.find((s) => s.id === id);

/** Feeds the running mission's state straight into the mission runner. */
function setMissionState(state: GameState) {
  Reflect.set(app.registry.missionRunner, "currentGameState", state);
}

async function abort() {
  void app.registry.missionRunner.abortMission();
  await vi.waitFor(() => expect(modalCount()).toBe(1));
  const text = document.querySelector(".modal-backdrop")?.textContent ?? "";
  click(".modal-backdrop .primary-button");
  await vi.waitFor(() => expect(modalCount()).toBe(0));
  return text;
}

afterEach(async () => {
  await closeApp(app);
});

describe("voidlock-6r1s1: mission reports say who extracted", () => {
  it("a lost mission marks each soldier", async () => {
    preparePage();
    app = await newApp();
    const report = app.registry.missionCoordinator.generateMissionReport(
      missionState("Lost", [unit("out", UnitState.Extracted), unit("in", UnitState.Idle)]),
      null,
      1,
    );
    expect(report.soldierResults.map((r) => r.extracted)).toEqual([true, false]);
  });

  it("kills the soldiers still on the map when the mission is lost", async () => {
    preparePage();
    app = await newApp();
    const { node, first, second } = startMission();
    const report = app.registry.missionCoordinator.generateMissionReport(
      missionState("Lost", [unit(first, UnitState.Extracted), unit(second, UnitState.Idle)]),
      node,
      1,
    );
    app.registry.campaignManager.processMissionResult(report);

    expect(soldier(first)?.status).toBe("Healthy");
    expect(soldier(second)?.status).toBe("Dead");
  });

  it("keeps an extracted soldier alive through an abort", async () => {
    preparePage();
    app = await newApp();
    const { first, second } = startMission();
    setMissionState(
      missionState("Playing", [unit(first, UnitState.Extracted, 60), unit(second, UnitState.Idle)]),
    );
    const text = await abort();

    expect(text).toContain("still on the map are lost");
    expect(soldier(first)?.status).toBe("Wounded");
    expect(soldier(second)?.status).toBe("Dead");
  });

  it("does not threaten losses that a Simulation campaign never takes", async () => {
    preparePage();
    app = await newApp();
    startMission({ deathRule: "Simulation" });
    const text = await abort();

    expect(text).toContain("return to menu?");
    expect(text).not.toContain("are lost");
  });

  it("counts everyone as still on the map when there is no mission state", async () => {
    preparePage();
    app = await newApp();
    const { first, second } = startMission();
    const end = vi.spyOn(app.registry.campaignManager, "processMissionResult");
    await abort();

    expect(end.mock.calls[0]?.[0].soldierResults.map((r) => [r.soldierId, r.extracted])).toEqual([
      [first, false],
      [second, false],
    ]);
    end.mockRestore();
    expect(simulation.calls.stop).toHaveBeenCalled();
  });
});
