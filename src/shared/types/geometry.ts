import { z } from "zod";

export type Vector2 = { x: number; y: number };

/**
 * Branded coordinate spaces (voidlock-0jcjp). Vector2 is structural, so ANY
 * object with numeric x/y satisfies it — including MouseEvent, whose .x/.y
 * alias clientX/clientY. That is exactly how the shipped click-targeting bug
 * (voidlock-yo70s) type-checked. Branded positions only exist through the
 * converters below, so a MouseEvent (or a position from the wrong space) is
 * a compile error where a specific space is required.
 *
 * Spaces:
 * - ScreenPos: client/screen pixels (MouseEvent.clientX/Y).
 * - WorldPos:  world cells as floats (cell centers at .5 offsets).
 * Cell coordinates (integer cell indices) remain bare Vector2 for now.
 */
const CoordSchema = z.object({ x: z.number(), y: z.number() });

export const WorldPosSchema = CoordSchema.brand<"WorldPos">();
export type WorldPos = z.infer<typeof WorldPosSchema>;

export const ScreenPosSchema = CoordSchema.brand<"ScreenPos">();
export type ScreenPos = z.infer<typeof ScreenPosSchema>;

/** Mints a WorldPos. Only use where a value is KNOWN to be in world space. */
export function asWorldPos(v: Vector2): WorldPos {
  return WorldPosSchema.parse(v);
}

/** Mints a ScreenPos. Only use where a value is KNOWN to be in screen space. */
export function asScreenPos(v: Vector2): ScreenPos {
  return ScreenPosSchema.parse(v);
}

/** World-space center of an integer cell coordinate. */
export function cellCenter(cell: Vector2): WorldPos {
  return asWorldPos({ x: Math.floor(cell.x) + 0.5, y: Math.floor(cell.y) + 0.5 });
}

export type WallDefinition = {
  p1: Vector2;
  p2: Vector2;
};

/**
 * Geometric rectangle definition.
 */
export type Rect = {
  x: number;
  y: number;
  width: number;
  height: number;
};
