/**
 * Gear health counts in a soldier's current health: buying armour does not
 * leave them hurt, and an armoured soldier who was not hit comes back fit.
 */
import { describe, expect, it } from "vitest";
import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import { MapGeneratorType } from "@src/shared/types";
import type { CampaignSoldier } from "@src/shared/campaign_types";
import { UnitUtils } from "@src/shared/utils/UnitUtils";
import {
  createManager,
  firstAccessible,
  KEY,
  newCampaign,
  report,
} from "../campaign/helpers";

const full = (s: CampaignSoldier) => UnitUtils.calculateEffectiveStats(s).maxHp;

function spawned(soldier: { hp: number; maxHp: number; body?: string }) {
  const engine = new CoreEngine({
    map: MapFactory.generate({ width: 6, height: 6, type: MapGeneratorType.DenseShip, seed: 3 }),
    seed: 3,
    squadConfig: { soldiers: [{ archetypeId: "assault", ...soldier }], inventory: {} },
    agentControlEnabled: true,
  });
  return engine.getState().units[0];
}

describe("voidlock-8fdoz: armour is part of current health", () => {
  it("buying armour raises current health with the maximum, and taking it off lowers both", () => {
    const { manager, state } = newCampaign("Clone");
    const soldier = state.roster[0];
    const bare = soldier.maxHp;

    manager.assignEquipment(soldier.id, { body: "light_recon" });
    expect([soldier.hp, full(soldier)]).toEqual([bare + 50, bare + 50]);

    manager.assignEquipment(soldier.id, { body: "heavy_plate" });
    expect([soldier.hp, full(soldier)]).toEqual([bare + 100, bare + 100]);

    manager.assignEquipment(soldier.id, { body: undefined });
    expect([soldier.hp, full(soldier)]).toEqual([bare, bare]);
  });

  it("healing, resting and reviving restore the armoured maximum", () => {
    const { manager, state } = newCampaign("Clone");
    const [healed, rested, revived] = state.roster;
    for (const s of [healed, rested, revived]) {
      manager.assignEquipment(s.id, { body: "light_recon" });
    }
    healed.status = "Wounded";
    healed.hp = 1;
    revived.status = "Dead";
    revived.hp = 0;
    rested.status = "Wounded";
    rested.recoveryTime = 1;
    rested.hp = 1;
    state.scrap = 1000;

    manager.healSoldier(healed.id);
    manager.reviveSoldier(revived.id);
    const node = firstAccessible(state);
    manager.selectNode(node.id);
    const result = report(state, node.id, "Won");
    result.soldierResults = [];
    manager.processMissionResult(result);

    for (const s of [healed, rested, revived]) expect(s.hp).toBe(full(s));
  });

  it("an armoured soldier deploys at full health", () => {
    for (const hp of [150, 100]) {
      // 100: a squad set up with base health, as custom missions build it.
      const unit = spawned({ hp, maxHp: 100, body: "light_recon" });
      expect([unit.hp, unit.maxHp]).toEqual([150, 150]);
    }
  });

  it("a hurt armoured soldier deploys as hurt as they are", () => {
    const unit = spawned({ hp: 120, maxHp: 100, body: "light_recon" });
    expect([unit.hp, unit.maxHp]).toEqual([120, 150]);
  });

  it("an older save's armoured fit soldiers are loaded at full health", () => {
    const { manager, state, storage } = newCampaign("Clone");
    const soldier = state.roster[0];
    manager.assignEquipment(soldier.id, { body: "light_recon" });
    soldier.hp = soldier.maxHp; // what saves up to 0.153 stored
    storage.save(KEY, structuredClone(state));

    const loaded = createManager(storage).manager.getState();
    expect(loaded?.roster[0].hp).toBe(soldier.maxHp + 50);
  });
});
