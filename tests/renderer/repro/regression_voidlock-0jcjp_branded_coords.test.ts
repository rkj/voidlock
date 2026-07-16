/**
 * @vitest-environment jsdom
 */
import { describe, it, expect } from "vitest";
import type { WorldPos, ScreenPos, Vector2, MoveCommand } from "@src/shared/types";
import { CommandType } from "@src/shared/types";
import { asWorldPos, asScreenPos, cellCenter } from "@src/shared/types";
import { asUnitId } from "@src/shared/types/ids";

describe("regression voidlock-0jcjp: branded coordinate spaces", () => {
  it("converters mint values and are identity on x/y", () => {
    const w = asWorldPos({ x: 4.5, y: 7.25 });
    expect(w).toEqual({ x: 4.5, y: 7.25 });

    const s = asScreenPos({ x: 100, y: 200 });
    expect(s).toEqual({ x: 100, y: 200 });

    expect(cellCenter({ x: 4, y: 7 })).toEqual({ x: 4.5, y: 7.5 });
    // cellCenter floors float inputs (accepts world positions as cells).
    expect(cellCenter({ x: 4.9, y: 7.1 })).toEqual({ x: 4.5, y: 7.5 });
  });

  it("rejects MouseEvent and bare Vector2 where WorldPos is required", () => {
    const takesWorld = (p: WorldPos): Vector2 => p;

    const event = new MouseEvent("click", { clientX: 10, clientY: 20 });
    // This is exactly the shipped voidlock-yo70s bug: MouseEvent satisfied
    // the structural Vector2. It must NOT satisfy WorldPos.
    // @ts-expect-error MouseEvent must not be accepted as a world position
    takesWorld(event);

    const bare: Vector2 = { x: 1, y: 2 };
    // @ts-expect-error bare Vector2 must be minted via asWorldPos/cellCenter
    takesWorld(bare);

    const screen: ScreenPos = asScreenPos({ x: 1, y: 2 });
    // @ts-expect-error a screen position must not pass as a world position
    takesWorld(screen);

    // Minted values pass, and brands still read as plain Vector2.
    expect(takesWorld(asWorldPos(bare))).toEqual({ x: 1, y: 2 });
  });

  it("Command targets require minted world positions (voidlock-l7qgh)", () => {
    const ok: MoveCommand = {
      type: CommandType.MOVE_TO,
      unitIds: [asUnitId("s1")],
      target: cellCenter({ x: 4, y: 7 }),
    };
    expect(ok.target).toEqual({ x: 4.5, y: 7.5 });

    const bad: MoveCommand = {
      type: CommandType.MOVE_TO,
      unitIds: [asUnitId("s1")],
      // @ts-expect-error bare coordinates must be minted (asWorldPos/cellCenter)
      target: { x: 4, y: 7 },
    };
    expect(bad).toBeDefined();
  });
});
