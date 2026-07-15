import { describe, it, expect } from "vitest";
import { TreeShipGenerator } from "@src/engine/generators/TreeShipGenerator";
import { CellType } from "@src/shared/types";
import { MapSemanticValidator } from "@src/engine/map/MapSemanticValidator";

describe("TreeShipGenerator", () => {
  it("should generate a valid map with a tree structure", () => {
    const generator = new TreeShipGenerator(12345, 16, 16);
    const map = generator.generate();

    expect(map.width).toBe(16);
    expect(map.height).toBe(16);

    const floors = map.cells.filter((c) => c.type === CellType.Floor);
    expect(floors.length).toBeGreaterThan(20);

    // Basic feature check
    expect(map.spawnPoints?.length).toBeGreaterThan(0);
    expect(map.extraction).toBeDefined();
    expect(map.objectives?.length).toBeGreaterThan(0);
    expect(map.doors?.length).toBeGreaterThan(0);
  });

  it("should generate a large map (e.g. 40x40) without clamping and pass validation", () => {
    const generator = new TreeShipGenerator(42, 40, 40);
    const map = generator.generate();

    expect(map.width).toBe(40);
    expect(map.height).toBe(40);

    const validation = MapSemanticValidator.validate(map);
    expect(validation.isValid).toBe(true);

    const floors = map.cells.filter((c) => c.type === CellType.Floor);
    expect(floors.length).toBeGreaterThan(50);
  });
});
