// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigManager } from "@src/renderer/ConfigManager";
import { MissionSetupManager } from "@src/renderer/app/MissionSetupManager";
import { GameClient } from "@src/client/GameClient";
import { setLocale } from "@src/renderer/i18n";
import { MapGeneratorType, MissionType } from "@src/shared/types";
import { MockStorageProvider } from "@src/engine/persistence/MockStorageProvider";

describe("voidlock-w8pv1: custom depth config, persistence, replay, and localized help", () => {
  beforeEach(() => {
    localStorage.clear();
    setLocale("en-corporate");
    document.body.innerHTML = `
      <label for="map-campaign-depth"><span id="depth-lbl"></span>: <span id="map-campaign-depth-value"></span></label>
      <input type="range" id="map-campaign-depth" value="1" min="1" max="7" step="1" />
      <div id="map-campaign-depth-help"></div>
    `;
  });

  afterEach(() => {
    setLocale("en-corporate");
    localStorage.clear();
  });

  it("loads an old saved custom config without enemyRosterRank as Sector 1 (rank 0)", () => {
    const oldConfig = ConfigManager.getDefault() as Record<string, unknown>;
    delete oldConfig.enemyRosterRank;
    localStorage.setItem("voidlock_custom_config", JSON.stringify(oldConfig));

    const loaded = ConfigManager.loadCustom();
    expect(loaded).not.toBeNull();
    expect(loaded!.enemyRosterRank).toBe(0);
  });

  it("round-trips enemyRosterRank through ConfigManager custom storage", () => {
    const cfg = { ...ConfigManager.getDefault(), enemyRosterRank: 3 };
    ConfigManager.saveCustom(cfg);
    expect(ConfigManager.loadCustom()!.enemyRosterRank).toBe(3);
  });

  it("preserves enemyRosterRank in GameClient in-progress persistence and replay data", () => {
    const storage = new MockStorageProvider();
    const postMessage = vi.fn();
    const terminate = vi.fn();
    const origWorker = globalThis.Worker;
    globalThis.Worker = class {
      public postMessage = postMessage;
      public terminate = terminate;
      public onmessage: unknown = null;
      public onerror: unknown = null;
    } as unknown as typeof Worker;
    try {
      const client = new GameClient(
        () => ({
          generate: () => ({
            width: 6,
            height: 6,
            cells: [],
            doors: [],
            spawnPoints: [],
            squadSpawn: { x: 0, y: 0 },
            extraction: { x: 5, y: 5 },
          }),
          load: (m: unknown) => m,
        }) as never,
        storage,
      );
      client.init({
        seed: 99,
        mapGeneratorType: MapGeneratorType.DenseShip,
        missionType: MissionType.Default,
        width: 6,
        height: 6,
        spawnPointCount: 1,
        squadConfig: { soldiers: [{ archetypeId: "assault" }], inventory: {} },
        enemyRosterRank: 5,
      });

      const persisted = client.loadPersistedMissionState();
      expect(persisted).not.toBeNull();
      expect(persisted!.config.enemyRosterRank).toBe(5);

      const replay = client.getReplayData();
      expect(replay).not.toBeNull();
      expect(replay!.enemyRosterRank).toBe(5);

      // Loading a replay with enemyRosterRank carries it into the worker INIT message
      postMessage.mockClear();
      client.loadReplay({ ...replay!, enemyRosterRank: 4 });
      const initCall = postMessage.mock.calls[0][0];
      expect(initCall.payload.enemyRosterRank).toBe(4);
    } finally {
      globalThis.Worker = origWorker;
    }
  });

  it("renders dynamic localized help text for all four locales with no internal names or 'rank'", () => {
    const manager = new MissionSetupManager(
      { getState: () => null } as never,
      { setTheme: () => {} } as never,
      {} as never,
    );
    const help = () => document.getElementById("map-campaign-depth-help")!.textContent!;
    const value = () => document.getElementById("map-campaign-depth-value")!.textContent!;

    for (const locale of ["en-corporate", "en-standard", "pl-corporate", "pl"] as const) {
      setLocale(locale);
      const isPl = locale.startsWith("pl");

      manager.enemyRosterRank = 0;
      manager.updateDepthInput();
      expect(value()).toBe(isPl ? "Sektor 1" : "Sector 1");
      expect(help()).toBe(isPl ? "Tylko podstawowi przeciwnicy." : "Original enemies only.");

      manager.enemyRosterRank = 3;
      manager.updateDepthInput();
      expect(value()).toBe(isPl ? "Sektor 4" : "Sector 4");
      expect(help()).toContain(isPl ? "Czyhacz" : "Lurker");
      expect(help()).toContain(isPl ? "Kwasowy strzelec" : "Acid Marksman");
      expect(help().toLowerCase()).not.toContain("rank");
      expect(help()).not.toContain("acid-marksman");

      manager.enemyRosterRank = 5;
      manager.updateDepthInput();
      expect(value()).toBe(isPl ? "Sektor 6" : "Sector 6");
      expect(help()).toContain(isPl ? "Wyłamywacz" : "Breacher");
      expect(help()).toContain(isPl ? "Pijawka sygnałowa" : "Signal Leech");
      expect(help()).toContain(isPl ? "wieżyczkę" : "sentry");
      expect(help().toLowerCase()).not.toContain("rank");
      expect(help()).not.toContain("signal-leech");
    }
  });
});
