import { describe, it, expect } from "vitest";
import { MapFactory } from "@src/engine/map/MapFactory";
import { MapGeneratorType } from "@src/shared/types";

describe("voidlock-spawn-crash-wp9pn: more enemy spawns than the ship has rooms", () => {
  it.each([12, 13, 14, 15])("generates a %i cell ship with 10 spawns", (size) => {
    const map = new MapFactory({
      seed: 1,
      width: size,
      height: size,
      type: MapGeneratorType.Procedural,
      spawnPointCount: 10,
    }).generate();

    expect(map.spawnPoints!.length).toBeGreaterThan(0);
    expect(map.spawnPoints!.length).toBeLessThanOrEqual(10);
  });
});
