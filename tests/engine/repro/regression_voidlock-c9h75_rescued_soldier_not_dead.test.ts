import { expect, it } from "vitest";
import { CommandType } from "@src/shared/types";
import { PROLOGUE_SOLDIER, startPrologue } from "@tests/helpers/PrologueFactory";

it("voidlock-c9h75: a Training Drone hit reversed by rescue records no death", () => {
  const engine = startPrologue(1);
  engine.applyCommand({
    type: CommandType.SET_ENGAGEMENT,
    unitIds: [PROLOGUE_SOLDIER],
    mode: "IGNORE",
  });

  const state = () => engine.getRawState();
  for (let tick = 0; tick < 18_750 && !state().stats.prologueRescues; tick++) {
    engine.update(16);
  }

  expect(state().stats.prologueRescues).toBe(1);
  expect(state().stats.casualties).toBe(0);
  expect(state().units[0].hp).toBeGreaterThan(0);
  expect(state().units[0].killedBy).toBeUndefined();
  expect(state().units[0].diedAt).toBeUndefined();
});
