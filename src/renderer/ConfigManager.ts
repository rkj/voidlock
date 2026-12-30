import { DEFAULT_CUSTOM_WAVE_GROWTH } from "@src/renderer/customMissionDefaults";
import { MapGeneratorType, MissionType, UnitStyle } from "@src/shared/types";
import type { SquadSoldierConfig } from "@src/shared/types";
import { GameConfigSchema, GlobalConfigSchema } from "@src/shared/schemas";
import { Logger } from "@src/shared/Logger";

import { z } from "zod";

export type GameConfig = z.infer<typeof GameConfigSchema>;
export type GlobalConfig = z.infer<typeof GlobalConfigSchema>;

const CUSTOM_STORAGE_KEY = "voidlock_custom_config";
const CAMPAIGN_STORAGE_KEY = "voidlock_campaign_config";
const GLOBAL_STORAGE_KEY = "voidlock_global_config";
const DIFFICULTY_STORAGE_KEY = "voidlock_last_difficulty";
const CAMPAIGN_PAID_KEY = "voidlock_campaign_paid_supplies";

export class ConfigManager {
  public static saveCustom(config: GameConfig, global?: GlobalConfig) {
    if (global) {
      this.saveGlobal(global);
    }
    this.save(CUSTOM_STORAGE_KEY, config);
  }

  public static saveCampaign(config: GameConfig, global?: GlobalConfig) {
    if (global) {
      this.saveGlobal(global);
    }
    this.save(CAMPAIGN_STORAGE_KEY, config);
  }

  /** The difficulty the last campaign was started on. */
  public static loadLastDifficulty(): string | null {
    try {
      return localStorage.getItem(DIFFICULTY_STORAGE_KEY);
    } catch (e) {
      Logger.warn("Failed to load the last difficulty", e);
      return null;
    }
  }

  public static saveLastDifficulty(difficulty: string) {
    try {
      localStorage.setItem(DIFFICULTY_STORAGE_KEY, difficulty);
    } catch (e) {
      Logger.warn("Failed to save the last difficulty", e);
    }
  }

  public static saveGlobal(config: GlobalConfig) {
    try {
      localStorage.setItem(GLOBAL_STORAGE_KEY, JSON.stringify(config));
    } catch (e) {
      Logger.warn("Failed to save global configuration:", e);
    }
  }

  public static loadGlobal(): GlobalConfig {
    const isProd =
      import.meta?.env?.PROD ||
      (typeof process !== "undefined" &&
        process.env?.NODE_ENV === "production");
    const defaultGlobal: GlobalConfig = {
      unitStyle: UnitStyle.TacticalIcons,
      themeId: "default",
      phosphor: "green",
      logLevel: isProd ? "ERROR" : "INFO",
      debugSnapshots: false,
      debugSnapshotInterval: 0,
      debugOverlayEnabled: false,
      cloudSyncEnabled: false,
      locale: "en-corporate",
    };

    try {
      const json = localStorage.getItem(GLOBAL_STORAGE_KEY);
      if (!json) return defaultGlobal;
      const loaded = JSON.parse(json);

      const result = GlobalConfigSchema.safeParse(loaded);
      if (result.success) {
        return result.data as GlobalConfig;
      }
      return defaultGlobal;
    } catch (_e) {
      return defaultGlobal;
    }
  }

  /**
   * How many of each supply the campaign squad carries were bought, or null for
   * a save from before this was recorded.
   */
  public static loadPaidSupplies(): Record<string, number> | null {
    try {
      const json = localStorage.getItem(CAMPAIGN_PAID_KEY);
      if (!json) return null;
      const result = z.record(z.string(), z.number()).safeParse(JSON.parse(json));
      return result.success ? result.data : null;
    } catch (_e) {
      return null;
    }
  }

  public static savePaidSupplies(paid: Record<string, number>) {
    try {
      localStorage.setItem(CAMPAIGN_PAID_KEY, JSON.stringify(paid));
    } catch (e) {
      Logger.warn("Failed to save the supply receipts:", e);
    }
  }

  public static clearCampaign() {
    try {
      localStorage.removeItem(CAMPAIGN_PAID_KEY);
      localStorage.removeItem(CAMPAIGN_STORAGE_KEY);
      Logger.info(`Campaign configuration cleared from LocalStorage.`);
    } catch (e) {
      Logger.warn("Failed to clear the campaign configuration:", e);
    }
  }

  private static save(key: string, config: GameConfig) {
    try {
      const json = JSON.stringify(config);
      localStorage.setItem(key, json);
      Logger.info(`Configuration saved to LocalStorage (${key}).`);
    } catch (e) {
      Logger.warn(`Failed to save configuration to LocalStorage (${key}):`, e);
    }
  }

  public static loadCustom(): GameConfig | null {
    const config = this.load(CUSTOM_STORAGE_KEY);
    if (config) return config;

    // Migration from old keys
    const oldConfig =
      this.load("voidlock_legacy_custom_config") ??
      this.load("voidlock_legacy_config");
    if (oldConfig) {
      this.saveCustom(oldConfig);
      return oldConfig;
    }

    return null;
  }

  public static loadCampaign(): GameConfig | null {
    const config = this.load(CAMPAIGN_STORAGE_KEY);
    if (config) return config;

    // Migration from old key
    const oldCampaign = this.load("voidlock_legacy_campaign_config");
    if (oldCampaign) {
      this.saveCampaign(oldCampaign);
      return oldCampaign;
    }

    return null;
  }

  private static load(key: string): GameConfig | null {
    try {
      const json = localStorage.getItem(key);
      if (!json) return null;
      const loaded = JSON.parse(json);

      const result = GameConfigSchema.safeParse(loaded);
      if (result.success) {
        return result.data as GameConfig;
      }

      // If validation fails, we can still try to recover using the manual merger
      // to avoid breaking user settings on minor schema changes.
      Logger.warn(
        `ConfigManager: Validation failed for ${key}, attempting recovery.`,
      );
      const defaults = this.getDefault();
      if (typeof loaded === "object" && loaded !== null) {
        return this.validateAndMerge(
          loaded as Record<string, unknown>,
          defaults,
        );
      }
      return null;
    } catch (e) {
      Logger.warn(
        `Failed to load configuration from LocalStorage (${key}):`,
        e,
      );
      return null;
    }
  }

  private static validateAndMerge(
    loaded: Record<string, unknown>,
    defaults: GameConfig,
  ): GameConfig {
    const result = { ...defaults };

    // Numeric fields
    const numericFields: (keyof GameConfig)[] = [
      "mapWidth",
      "mapHeight",
      "spawnPointCount",
      "lastSeed",
      "startingThreatLevel",
      "baseEnemyCount",
      "enemyGrowthPerMission",
      "enemyRosterRank",
      "bonusLootCount",
      "debugSnapshotInterval",
    ];
    for (const field of numericFields) {
      const val = loaded[field];
      if (typeof val === "number" && !isNaN(val)) {
        (result as Record<string, unknown>)[field] =
          field === "enemyRosterRank"
            ? Math.min(6, Math.max(0, Math.round(val)))
            : val;
      }
    }

    // Boolean fields
    const booleanFields: (keyof GameConfig)[] = [
      "fogOfWarEnabled",
      "debugOverlayEnabled",
      "losOverlayEnabled",
      "agentControlEnabled",
      "allowTacticalPause",
      "manualDeployment",
    ];
    for (const field of booleanFields) {
      const val = loaded[field];
      if (typeof val === "boolean") {
        (result as Record<string, unknown>)[field] = val;
      }
    }

    // String fields
    if (typeof loaded.campaignNodeId === "string") {
      result.campaignNodeId = loaded.campaignNodeId;
    }

    // Enum fields
    if (
      Object.values(MapGeneratorType).includes(
        loaded.mapGeneratorType as MapGeneratorType,
      )
    ) {
      result.mapGeneratorType = loaded.mapGeneratorType as MapGeneratorType;
    }
    if (
      Object.values(MissionType).includes(loaded.missionType as MissionType)
    ) {
      result.missionType = loaded.missionType as MissionType;
    }

    // Complex fields: squadConfig
    const loadedSquad = loaded.squadConfig;
    if (
      loadedSquad &&
      typeof loadedSquad === "object" &&
      !Array.isArray(loadedSquad)
    ) {
      const squad = loadedSquad as Record<string, unknown>;
      if (Array.isArray(squad.soldiers)) {
        result.squadConfig.soldiers = squad.soldiers.filter(
          (s: unknown) =>
            s &&
            typeof s === "object" &&
            "archetypeId" in s &&
            typeof (s as Record<string, unknown>).archetypeId === "string",
        ) as SquadSoldierConfig[];
        /* if (result.squadConfig.soldiers.length === 0) {
          result.squadConfig.soldiers = [...defaults.squadConfig.soldiers];
        } */
      }

      if (squad.inventory && typeof squad.inventory === "object") {
        result.squadConfig.inventory = {
          ...(squad.inventory as Record<string, number>),
        };
      }
    }

    return result;
  }

  public static getDefault(): GameConfig {
    return {
      mapWidth: 10,
      mapHeight: 10,
      spawnPointCount: 3,
      fogOfWarEnabled: true,
      debugOverlayEnabled: false,
      losOverlayEnabled: false,
      agentControlEnabled: true,
      allowTacticalPause: true,
      mapGeneratorType: MapGeneratorType.DenseShip,
      missionType: MissionType.Default,
      lastSeed: Date.now(),
      startingThreatLevel: 0,
      baseEnemyCount: 3,
      enemyGrowthPerMission: DEFAULT_CUSTOM_WAVE_GROWTH,
      enemyRosterRank: 0,
      bonusLootCount: 0,
      debugSnapshotInterval: 0,
      manualDeployment: true,
      squadConfig: {
        soldiers: [
          { archetypeId: "assault" },
          { archetypeId: "medic" },
          { archetypeId: "scout" },
          { archetypeId: "assault" },
        ],
        inventory: { medkit: 1, frag_grenade: 2 },
      },
    };
  }
}
