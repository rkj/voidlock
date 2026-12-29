/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest";
import type { GameApp } from "@src/renderer/app/GameApp";
import { ConfigManager } from "@src/renderer/ConfigManager";
import { closeApp, newApp } from "@tests/renderer/navigation/harness";

let app: GameApp;
afterEach(() => closeApp(app));

it("voidlock-566c2: recreating an unnamed squad for the same seed retains its names", async () => {
  app = await newApp();
  const setup = app.registry.missionSetupManager;
  const defaults = ConfigManager.getDefault();
  const unnamed = () => ({
    ...defaults,
    lastSeed: 789,
    squadConfig: {
      ...defaults.squadConfig,
      soldiers: defaults.squadConfig.soldiers.map(({ name: _discard, ...soldier }) => soldier),
    },
  });
  const start = () => {
    ConfigManager.saveCustom(unnamed(), ConfigManager.loadGlobal());
    setup.loadAndApplyConfig(false);
    return setup.currentSquad.soldiers.map((soldier) => soldier.name);
  };

  const names = start();
  expect(names.length).toBeGreaterThan(0);
  expect(names.every(Boolean)).toBe(true);
  expect(start()).toEqual(names);
});
