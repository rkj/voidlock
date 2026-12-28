// @vitest-environment jsdom
/**
 * A lost prologue was recorded in the campaign: its node was spent and its
 * soldier killed, so "Restart Tutorial" could not restart it and the Ready Room
 * lesson that follows a finished prologue was lost (voidlock-6arpg).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import {
  newApp,
  closeApp,
  startCampaign,
  campaign,
  nav,
  click,
  expectOn,
  simulation,
} from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";
import type { GameState, Unit } from "@src/shared/types";
import { MissionType, UnitState } from "@src/shared/types";
import { isReadyRoomTutorial } from "@src/renderer/controllers/tutorialStage";

let app: GameApp;

afterEach(async () => {
  await closeApp(app);
});

function missionState(
  status: "Playing" | "Won" | "Lost",
  soldierId: string,
): GameState {
  const state = status === "Lost" ? UnitState.Dead : UnitState.Extracted;
  const unit: Partial<Unit> = {
    id: soldierId as Unit["id"],
    name: soldierId,
    tacticalNumber: 1,
    state,
    hp: status === "Lost" ? 0 : 100,
    maxHp: 100,
    kills: 0,
    stats: { speed: 20, accuracy: 80, damage: 10, fireRate: 100, attackRange: 5 } as Unit["stats"],
  };
  return {
    t: 1000,
    seed: 1,
    status,
    missionType: MissionType.Prologue,
    map: { width: 6, height: 6, cells: [] },
    stats: { aliensKilled: 0, scrapGained: 0, threatLevel: 0 },
    units: [unit],
    enemies: [],
    objectives: [],
    loot: [],
    mines: [],
    turrets: [],
    squadInventory: {},
    settings: { isPaused: false, timeScale: 1, mode: "Simulation" },
  } as Partial<GameState> as GameState;
}

const prologueNode = () => {
  const node = campaign(app).nodes.find((n) => n.rank === 0);
  if (!node) throw new Error("No first node");
  return node;
};

/** Hands the running mission's state to whoever listens to the simulation. */
function send(state: GameState) {
  const listen = simulation.calls.onStateUpdate.mock.calls.at(-1) as [
    (state: GameState) => void,
  ];
  listen[0](state);
}

async function launchPrologue() {
  startCampaign(app, false);
  nav(app).switchScreen("campaign", true);
  nav(app).onCampaignNodeSelect(prologueNode());
  await expectOn(app, "equipment");
  app.registry.missionRunner.launchMission();
  return app.registry.missionSetupManager.currentSquad.soldiers[0].id ?? "";
}

describe("voidlock-6arpg: a lost prologue", () => {
  it.each(["Standard", "Ironman"])(
    "changes nothing in the campaign (%s)",
    async (difficulty) => {
      app = await newApp();
      startCampaign(app, false);
      const rules = campaign(app).rules;
      Object.assign(rules, { difficulty });
      const soldier = campaign(app).roster[0];
      nav(app).switchScreen("campaign", true);
      nav(app).onCampaignNodeSelect(prologueNode());
      app.registry.missionRunner.launchMission();

      send(missionState("Lost", soldier.id));

      expect(campaign(app).history).toEqual([]);
      expect(campaign(app).status).toBe("Active");
      expect(prologueNode().status).toBe("Accessible");
      expect(campaign(app).roster[0].status).toBe("Healthy");
    },
  );

  it("keeps the hurt soldier who won it in the squad (voidlock-2so7y)", async () => {
    app = await newApp();
    const soldierId = await launchPrologue();
    const won = missionState("Won", soldierId);
    won.units[0].hp = 40;

    send(won);
    await expectOn(app, "debrief");

    expect(campaign(app).roster.find((s) => s.id === soldierId)?.status).toBe("Healthy");
  });

  it("can be restarted, and still leads to the Ready Room lesson", async () => {
    app = await newApp();
    const soldierId = await launchPrologue();
    send(missionState("Lost", soldierId));
    await expectOn(app, "debrief");

    // What the "Restart Tutorial" button does.
    app.registry.missionRunner.launchMission();

    await expectOn(app, "mission");
    send(missionState("Won", soldierId));
    expect(campaign(app).history).toHaveLength(1);
    expect(isReadyRoomTutorial(campaign(app))).toBe(true);
  });

  it("can be played again after leaving its debrief", async () => {
    app = await newApp();
    const soldierId = await launchPrologue();
    send(missionState("Lost", soldierId));
    await expectOn(app, "debrief");

    click("#screen-debrief .debrief-button");
    await vi.waitFor(() => expectOn(app, "campaign"));

    nav(app).onCampaignNodeSelect(prologueNode());
    await expectOn(app, "equipment");
  });
});
