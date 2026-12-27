/**
 * @vitest-environment jsdom
 *
 * voidlock-tiny-maps-jg9gr: custom setup offered map sizes the generator cannot
 * build. DenseShip needs 5 cells a side, TreeShip 6, and a width of 4 or 5 also
 * set the enemy spawn count to 0, which no generator accepts.
 */
import { newApp, closeApp, click, simulation } from "../navigation/harness";
import { describe, it, expect, afterEach } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { ConfigManager } from "@src/renderer/ConfigManager";
import { MapGeneratorType } from "@src/shared/types";

const field = (id: string) => document.getElementById(id) as HTMLInputElement;

/** Types a value and leaves the field, as a player does. */
function enter(id: string, value: string) {
  field(id).value = value;
  field(id).dispatchEvent(new Event("input", { bubbles: true }));
  field(id).dispatchEvent(new Event("change", { bubbles: true }));
}

function chooseGenerator(type: MapGeneratorType) {
  const select = document.getElementById("map-generator-type") as HTMLSelectElement;
  select.value = type;
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

/** What the launched mission is generated from. */
function launch() {
  click("#btn-launch-mission");
  const [config] = simulation.calls.init.mock.calls[0] as [
    { width: number; height: number; spawnPointCount: number },
  ];
  return config;
}

describe("Custom setup map size limits", () => {
  let app: GameApp;
  afterEach(async () => {
    await closeApp(app);
  });

  const openSetup = async () => {
    app = await newApp();
    click("#btn-menu-custom");
  };

  it.each([
    [MapGeneratorType.Procedural, 5],
    [MapGeneratorType.DenseShip, 5],
    [MapGeneratorType.TreeShip, 6],
  ])("does not offer less than %s can build", async (generator, minimum) => {
    await openSetup();
    chooseGenerator(generator);

    enter("map-width", "3");
    enter("map-height", "2");

    expect(field("map-width").min).toBe(String(minimum));
    expect(field("map-width").value).toBe(String(minimum));
    expect(field("map-height").value).toBe(String(minimum));
    const config = launch();
    expect(config.width).toBe(minimum);
    expect(config.height).toBe(minimum);
    expect(config.spawnPointCount).toBeGreaterThanOrEqual(1);
  });

  it("raises a size that the newly chosen generator cannot build", async () => {
    await openSetup();
    chooseGenerator(MapGeneratorType.DenseShip);
    enter("map-width", "5");
    enter("map-height", "5");

    chooseGenerator(MapGeneratorType.TreeShip);

    expect(field("map-width").value).toBe("6");
    expect(launch()).toMatchObject({ width: 6, height: 6 });
  });

  it("leaves a half-typed number alone", async () => {
    await openSetup();

    field("map-width").value = "1";
    field("map-width").dispatchEvent(new Event("input", { bubbles: true }));
    expect(field("map-width").value).toBe("1");
    enter("map-width", "12");

    expect(launch().width).toBe(12);
  });

  it("raises a saved size from before the limits", async () => {
    app = await newApp();
    ConfigManager.saveCustom(
      {
        ...ConfigManager.getDefault(),
        mapGeneratorType: MapGeneratorType.DenseShip,
        mapWidth: 4,
        mapHeight: 4,
        spawnPointCount: 0,
      },
      ConfigManager.loadGlobal(),
    );

    click("#btn-menu-custom");

    expect(field("map-width").value).toBe("5");
    expect(launch()).toMatchObject({ width: 5, height: 5, spawnPointCount: 1 });
  });
});
