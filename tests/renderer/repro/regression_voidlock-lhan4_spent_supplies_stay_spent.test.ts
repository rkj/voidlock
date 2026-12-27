// @vitest-environment jsdom
/**
 * Supplies used in a campaign mission are gone afterwards
 * (voidlock-lhan4).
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
  modalCount,
  simulation,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import type { GameState } from "@src/shared/types";
import { MissionType } from "@src/shared/types";
import { ConfigManager } from "@src/renderer/ConfigManager";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

const stored = () => ConfigManager.loadCampaign()?.squadConfig;

function missionState(squadInventory: Record<string, number>): GameState {
  return {
    t: 1000,
    seed: 1,
    status: "Playing",
    missionType: MissionType.RecoverIntel,
    stats: { aliensKilled: 0, scrapGained: 0, threatLevel: 0, elitesKilled: 0 },
    units: [],
    enemies: [],
    objectives: [],
    loot: [],
    mines: [],
    turrets: [],
    squadInventory,
    settings: { isPaused: false, timeScale: 1 },
  } as Partial<GameState> as GameState;
}

/** A campaign mission carrying two grenades and a medkit. */
async function startMission(rules?: { deathRule: "Simulation" }) {
  app = await newApp();
  startCampaign(app);
  if (rules) Object.assign(campaign(app).rules, rules);
  const node = openNode(app);
  const squad = campaign(app).roster.slice(0, 2);
  const setup = app.registry.missionSetupManager;
  setup.currentCampaignNode = node;
  setup.currentSquad = {
    soldiers: squad.map((s) => ({ id: s.id, name: s.name, archetypeId: s.archetypeId })),
    inventory: { frag_grenade: 2, medkit: 1 },
  };
  setup.saveCurrentConfig();
  return { node, ids: squad.map((s) => s.id) };
}

async function abortWith(remaining: Record<string, number>) {
  nav(app).switchScreen("mission", true);
  Reflect.set(app.registry.missionRunner, "currentGameState", missionState(remaining));
  void app.registry.missionRunner.abortMission();
  await vi.waitFor(() => expect(modalCount()).toBe(1));
  click(".modal-backdrop .primary-button");
  await vi.waitFor(() =>
    expect(app.registry.screenManager.getCurrentScreen()).toBe("debrief"),
  );
}

describe("voidlock-lhan4: spent supplies stay spent", () => {
  it("keeps only what was left when the mission ended", async () => {
    await startMission();

    await abortWith({ frag_grenade: 0, medkit: 1 });

    expect(app.registry.missionSetupManager.currentSquad.inventory).toEqual({ frag_grenade: 0, medkit: 1 });
    expect(stored()?.inventory).toEqual({ frag_grenade: 0, medkit: 1 });
  });

  it("gives them back when a Simulation mission is retried", async () => {
    await startMission({ deathRule: "Simulation" });

    await abortWith({ frag_grenade: 0, medkit: 0 });

    expect(stored()?.inventory).toEqual({ frag_grenade: 2, medkit: 1 });
  });

  it("counts them after a mission resumed from a reload", async () => {
    const { node, ids } = await startMission();
    await closeApp(app);
    app = await reload();
    await app.registry.campaignManager.loadWithSync();
    simulation.persistedMission = {
      config: {
        seed: 1,
        campaignNodeId: node.id,
        squadConfig: { soldiers: [], inventory: {} },
      },
      commandLog: [],
      targetTick: 0,
    };

    expect(app.registry.missionRunner.resumeMission()).toBe(true);
    await abortWith({ frag_grenade: 1, medkit: 0 });

    expect(stored()?.inventory).toEqual({ frag_grenade: 1, medkit: 0 });
    expect(stored()?.soldiers.map((s) => s.id)).toEqual(ids);
  });
});
