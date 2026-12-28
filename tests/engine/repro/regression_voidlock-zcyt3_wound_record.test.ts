/**
 * A soldier who sits out carries why, and how hurt they are.
 */
import { describe, expect, it } from "vitest";
import { MissionReportSchema } from "@src/shared/schemas/campaign";
import { firstAccessible, newCampaign, createManager, KEY, report } from "../campaign/helpers";

function afterMission() {
  const context = newCampaign("Clone");
  const { manager, state } = context;
  const node = firstAccessible(state);
  manager.selectNode(node.id);
  const result = report(state, node.id, "Won");
  result.soldierResults = result.soldierResults.slice(0, 2);
  Object.assign(result.soldierResults[0], { status: "Wounded", healthLost: 35 });
  // The report survives validation with the field.
  manager.processMissionResult(MissionReportSchema.parse(result));
  return { ...context, soldiers: state.roster };
}

describe("voidlock-zcyt3: who sits out, and why", () => {
  it("records the cause and the health lost in the mission", () => {
    const { soldiers } = afterMission();
    const [hurt, fit] = soldiers;

    expect(hurt.status).toBe("Wounded");
    expect(hurt.woundCause).toBe("Mission");
    expect(hurt.hp).toBe(hurt.maxHp - 35);
    expect([fit.status, fit.woundCause, fit.hp]).toEqual(["Healthy", undefined, fit.maxHp]);
  });

  it("keeps both through a save and a load", () => {
    const { storage, state } = afterMission();
    expect(storage.load(KEY)).toBeTruthy();

    const loaded = createManager(storage).manager.getState();
    expect(loaded?.roster[0].woundCause).toBe("Mission");
    expect(loaded?.roster[0].hp).toBe(state.roster[0].hp);
  });

  it("forgets the cause once the soldier is healed", () => {
    const { manager, state } = afterMission();
    state.scrap = 100;
    manager.healSoldier(state.roster[0].id);

    expect(state.roster[0].woundCause).toBeUndefined();
    expect(state.roster[0].hp).toBe(state.roster[0].maxHp);
  });
});
