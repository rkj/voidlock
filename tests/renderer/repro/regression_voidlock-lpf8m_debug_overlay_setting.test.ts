// @vitest-environment jsdom
/**
 * The Debug Overlay checkbox of the custom setup was overwritten by the global
 * setting on save. They are now the one setting (voidlock-lpf8m).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { MissionSetupManager } from "@src/renderer/app/MissionSetupManager";
import { ConfigManager } from "@src/renderer/ConfigManager";

const manager = () => new MissionSetupManager(...([{}, {}, {}] as unknown as ConstructorParameters<typeof MissionSetupManager>));
const setGlobal = (on: boolean) =>
  ConfigManager.saveGlobal({ ...ConfigManager.loadGlobal(), debugOverlayEnabled: on });

describe("voidlock-lpf8m: the Debug Overlay checkbox", () => {
  beforeEach(() => localStorage.clear());

  it("shows the global setting", () => {
    const setup = manager();
    setGlobal(true);
    expect(setup.debugOverlayEnabled).toBe(true);
    expect(setup.saveCurrentConfig().debugOverlayEnabled).toBe(true);
  });

  it("changes the global setting, and saving the setup keeps it", () => {
    const setup = manager();
    setup.debugOverlayEnabled = true;
    expect(ConfigManager.loadGlobal().debugOverlayEnabled).toBe(true);
    setup.saveCurrentConfig();
    setGlobal(false);
    setup.saveCurrentConfig();
    expect(ConfigManager.loadGlobal().debugOverlayEnabled).toBe(false);
  });
});
