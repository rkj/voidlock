import { describe, it, expect } from "vitest";
import { newCampaign } from "./helpers";

describe("voidlock-15npd [A43]: the four wizard presets are distinct", () => {
  it.each([
    ["Simulation", "Simulation", true, 1000, 1, 11500, 14],
    ["Clone", "Clone", true, 600, 3, 9000, 6],
    ["Standard", "Iron", true, 400, 8, 10000, 6],
    ["Ironman", "Iron", false, 200, 9, 10000, 14],
  ])(
    "%s",
    (difficulty, deathRule, pause, scrap, baseEnemies, turnDurationMs, bossRoomMaxSteps) => {
      const { state } = newCampaign(difficulty);

      expect(state.rules).toMatchObject({
        difficulty,
        deathRule,
        allowTacticalPause: pause,
        startingScrap: scrap,
        baseEnemyCount: baseEnemies,
        enemyGrowthPerMission: 0.5,
        turnDurationMs,
        bossRoomMaxSteps,
      });
      expect(state.scrap).toBe(scrap);
    },
  );

  it("retains the saved budget and missing tuning of an older contract", () => {
    const { manager, storage, state } = newCampaign("Standard");
    const saved = structuredClone(state);
    saved.rules.baseEnemyCount = 4;
    saved.rules.enemyGrowthPerMission = 1.5;
    delete saved.rules.turnDurationMs;
    delete saved.rules.bossRoomMaxSteps;
    storage.save("voidlock_campaign_v1", saved);

    expect(manager.load()).toBe(true);
    const rules = manager.getState()?.rules;
    expect(rules?.baseEnemyCount).toBe(4);
    expect(rules?.enemyGrowthPerMission).toBe(1.5);
    expect(rules?.turnDurationMs).toBeUndefined();
    expect(rules?.bossRoomMaxSteps).toBeUndefined();
  });

  it("only Clone lets a dead soldier be revived for credits", () => {
    for (const [difficulty, revivable] of [
      ["Clone", true],
      ["Standard", false],
      ["Ironman", false],
    ] as const) {
      const { manager, state } = newCampaign(difficulty);
      state.scrap = 500;
      state.roster[0].status = "Dead";

      expect(manager.reviveSoldier(state.roster[0].id), difficulty).toBe(
        revivable,
      );
      expect(state.scrap, difficulty).toBe(revivable ? 300 : 500);
    }
  });
});
