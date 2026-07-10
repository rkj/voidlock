import { CoreEngine } from "@src/engine/CoreEngine";
import { MapFactory } from "@src/engine/map/MapFactory";
import { Logger } from "@src/shared/Logger";
import type {
  SquadConfig,
  MapDefinition} from "@src/shared/types";
import {
  MissionType,
  UnitState,
  CommandType,
  MapGeneratorType,
} from "@src/shared/types";

const ITERATIONS = 100; // Final verification
const DT = 50; // ms

function runSimulation() {
  let wins = 0;
  let losses = 0;
  let totalCasualties = 0;
  let winsWithCasualties = 0;

  Logger.info(`Starting Balance Simulation (${ITERATIONS} iterations)...`);

  for (let i = 0; i < ITERATIONS; i++) {
    const seed = Math.floor(Math.random() * 100000);
    // 8x8 Map
    const map: MapDefinition = MapFactory.generate({
      width: 8,
      height: 8,
      type: MapGeneratorType.DenseShip,
      seed,
    });

    // 4 Soldiers
    const squad: SquadConfig = {
      soldiers: [
        { archetypeId: "assault" },
        { archetypeId: "assault" },
        { archetypeId: "medic" },
        { archetypeId: "heavy" },
      ],
      inventory: { medkit: 2, frag_grenade: 4 },
    };

    // Enable agent control
    const engine = new CoreEngine({
      map,
      seed,
      squadConfig: squad,
      agentControlEnabled: true,
      debugOverlayEnabled: false,
      missionType: MissionType.Default,
    });

    // Auto-start for simulator
    engine.applyCommand({ type: CommandType.START_MISSION });

    let ticks = 0;
    // 5 minutes * 60 seconds * 1000 ms / DT
    const maxTicks = (5 * 60 * 1000) / DT;

    while (engine.getState().status === "Playing" && ticks < maxTicks) {
      engine.update(DT);
      ticks++;
    }

    const state = engine.getState();
    if (state.status === "Won") {
      wins++;
      const deadCount = state.units.filter(
        (u) => u.state === UnitState.Dead,
      ).length;
      totalCasualties += deadCount;
      if (deadCount > 0) winsWithCasualties++;
    } else {
      losses++;
    }

    if (i % 5 === 0) process.stdout.write(".");
  }

  Logger.info("\n--- Results ---");
  Logger.info(`Wins: ${wins} (${(wins / ITERATIONS) * 100}%)`);
  Logger.info(`Losses: ${losses}`);
  Logger.info(
    `Avg Casualties (Wins): ${(wins > 0 ? totalCasualties / wins : 0).toFixed(2)}`,
  );
  Logger.info(
    `Wins with Casualties: ${winsWithCasualties} (${(wins > 0 ? (winsWithCasualties / wins) * 100 : 0).toFixed(1)}%)`,
  );
}

runSimulation();
