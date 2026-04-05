import { describe, it, expect } from "vitest";
import { MapFactory } from "@src/engine/map/MapFactory";

describe("MapFactory Bounds Checks (Finding 1.4)", () => {
  it("should throw a clear error when ASCII input is empty", () => {
    expect(() => MapFactory.fromAscii("")).toThrow(/empty input/);
  });

  it("should throw a clear error when ASCII input has inconsistent line lengths", () => {
    const ascii = `
+---+
| .
+---+`;
    // Line 1 is length 5, line 2 is length 3
    expect(() => MapFactory.fromAscii(ascii)).toThrow(/Invalid ASCII map: line 1/);
  });

  it("should throw a clear error when ASCII input is too small to contain cells", () => {
    const ascii = `
+
|
+`;
    expect(() => MapFactory.fromAscii(ascii)).toThrow(/dimensions too small/);
  });

  it("should succeed with valid rectangular ASCII map", () => {
    const ascii = `
+-+
| |
+-+`;
    const map = MapFactory.fromAscii(ascii);
    expect(map.width).toBe(1);
    expect(map.height).toBe(1);
  });
});
