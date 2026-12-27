import { describe, it, expect } from "vitest";
import { makeEngine } from "@tests/helpers/EngineFactory";
import { makeFloorMap } from "@tests/helpers/MapFactory";
import { CommandType } from "@src/shared/types";
import { asWorldPos } from "@src/shared/types/geometry";

describe("voidlock-ttk6v: a second order still hands control back", () => {
  const orders = () => {
    const engine = makeEngine({
      map: makeFloorMap(10, 10, { extraction: { x: 0, y: 0 } }),
      squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
    });
    const id = engine.getState().units[0].id;
    const move = (x: number) =>
      engine.applyCommand({
        type: CommandType.MOVE_TO,
        unitIds: [id],
        target: asWorldPos({ x: x + 0.5, y: 0.5 }),
      });
    return { engine, id, move };
  };

  const arrive = (engine: ReturnType<typeof orders>["engine"]) => {
    for (let i = 0; i < 600; i++) {
      engine.update(16);
      if (engine.getState().units[0].aiEnabled) return true;
    }
    return false;
  };

  it("resumes after the second of two move orders", () => {
    const { engine, move } = orders();
    move(5);
    move(3);

    expect(engine.getState().units[0].aiEnabled).toBe(false);
    expect(arrive(engine)).toBe(true);
  });

  it("stays held when the second order is Stop", () => {
    const { engine, id, move } = orders();
    move(5);
    engine.applyCommand({ type: CommandType.STOP, unitIds: [id] });

    expect(arrive(engine)).toBe(false);
  });

  it("stays held when a soldier already held is moved twice", () => {
    const { engine, id, move } = orders();
    engine.applyCommand({ type: CommandType.STOP, unitIds: [id] });
    move(5);
    move(3);

    expect(arrive(engine)).toBe(false);
  });
});
