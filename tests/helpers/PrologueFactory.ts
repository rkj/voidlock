import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import { SoldierFactory } from "@src/engine/campaign/SoldierFactory";
import { MapSchemaValidator } from "@src/shared/validation/MapSchemaValidator";
import { EngineMode, MapGeneratorType, MissionType } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";
import prologueMap from "@src/content/maps/prologue.json";

export const PROLOGUE_SOLDIER = asUnitId("soldier_0");

/** The prologue with the settings the client sends. */
export function startPrologue(seed: number): CoreEngine {
  const data = MapSchemaValidator.validate(prologueMap).data!;
  const map = new MapFactory({
    seed,
    width: data.width,
    height: data.height,
    type: MapGeneratorType.Static,
    spawnPointCount: 1,
    bonusLootCount: 0,
  }).load(data);
  const soldier = SoldierFactory.createSoldier("assault", [], {
    id: PROLOGUE_SOLDIER,
    name: "Rook",
  });
  return new CoreEngine({
    map,
    seed,
    squadConfig: {
      soldiers: [
        {
          id: soldier.id,
          name: soldier.name,
          archetypeId: soldier.archetypeId,
          hp: soldier.hp,
          maxHp: soldier.maxHp,
          soldierAim: soldier.soldierAim,
          ...soldier.equipment,
        },
      ],
      inventory: { medkit: 1, frag_grenade: 2 },
    },
    missionType: MissionType.Prologue,
    agentControlEnabled: true,
    debugOverlayEnabled: false,
    missionDepth: 0,
    campaignNodeId: "node-0-0",
    skipDeployment: true,
    mode: EngineMode.Simulation,
  });
}
