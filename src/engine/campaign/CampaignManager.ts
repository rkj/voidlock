import type { CampaignSoldier, CampaignState, CampaignNode, CampaignOverrides, MissionReport } from "@src/shared/campaign_types";
import type { GameRules } from "@src/shared/campaign_types";
import { Logger } from "@src/shared/Logger";
import { PRNG } from "@src/shared/PRNG";
import { MapGeneratorType } from "@src/shared/types";
import type { StorageProvider } from "@src/engine/persistence/StorageProvider";
import { SectorMapGenerator } from "@src/engine/generators/SectorMapGenerator";
import { RosterManager } from "./RosterManager";
import { MissionReconciler, type MissionOutcome } from "./MissionReconciler";
import {
  readCampaign,
  type CampaignLoadResult,
  type CampaignRefusalReason,
} from "./CampaignLoader";
import { canStillFieldSoldier } from "./Bankruptcy";
import { rulesForDifficulty } from "./DifficultyPresets";
import { EventManager } from "./EventManager";
import { MetaManager } from "./MetaManager";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";

const STORAGE_KEY: string = CAMPAIGN_DEFAULTS.STORAGE_KEY;
const LEGACY_STORAGE_KEY = "voidlock_campaign_state";

export class CampaignManager {
  private metaManager: MetaManager;
  private state: CampaignState | null = null;
  private loadResult: CampaignLoadResult = { status: "empty" };
  /** The campaign was read from the legacy key and has not been saved since. */
  private legacyPending = false;
  private storage: StorageProvider;
  private listeners: Set<() => void> = new Set();

  public constructor(storage: StorageProvider, metaManager: MetaManager) {
    this.metaManager = metaManager;
    this.storage = storage;
    this.load();
  }

  

  public getState(): CampaignState | null {
    return this.state;
  }

  /**
   * Loads the stored campaign. Returns false if there is none or it was
   * refused; {@link getLoadResult} says which. Never writes to storage.
   */
  public load(): boolean {
    return this.applyStored(this.storage.load<unknown>(STORAGE_KEY));
  }

  /**
   * Loads the campaign state from storage and performs a cloud sync check if supported.
   */
  public async loadWithSync(): Promise<boolean> {
    if (!this.storage.loadWithSync) return this.load();

    return this.applyStored(
      await this.storage.loadWithSync<unknown>(STORAGE_KEY),
    );
  }

  /**
   * What the last load did, for telling the player why a save was refused.
   */
  public getLoadResult(): CampaignLoadResult {
    return this.loadResult;
  }

  /** Applies the stored save, or the legacy one if there is no other. */
  private applyStored(stored: unknown): boolean {
    this.legacyPending = false;
    const unreadable: { reason: CampaignRefusalReason; detail: string } = {
      reason: "unreadable",
      detail: "The stored save cannot be parsed.",
    };
    // An unreadable save must not give way to an older legacy one.
    if (!stored && this.storage.isUnreadable?.(STORAGE_KEY)) {
      return this.refuse(unreadable);
    }

    const data = stored ?? this.storage.load<unknown>(LEGACY_STORAGE_KEY);
    if (!data) {
      if (this.storage.isUnreadable?.(LEGACY_STORAGE_KEY)) {
        return this.refuse(unreadable);
      }
      this.loadResult = { status: "empty" };
      return false;
    }

    const read = readCampaign(data);
    if (!("state" in read)) return this.refuse(read);

    this.legacyPending = !stored;
    this.state = read.state;
    this.loadResult = { status: "loaded", migrated: read.migrated };
    return true;
  }

  private refuse(why: {
    reason: CampaignRefusalReason;
    detail: string;
  }): false {
    Logger.warn(
      `CampaignManager: Refused campaign save (${why.reason}):`,
      why.detail,
    );
    this.state = null;
    this.loadResult = { status: "refused", ...why };
    return false;
  }

  /**
   * Saves the current campaign state to storage.
   */
  private save(): void {
    if (this.state) {
      this.state.lastModifiedAt = Date.now();
      this.storage.save(STORAGE_KEY, this.state);
      // A legacy save goes only once the new one is in place.
      if (this.legacyPending && this.storage.load(STORAGE_KEY)) {
        this.storage.remove(LEGACY_STORAGE_KEY);
        this.legacyPending = false;
      }
      this.notifyListeners();
    }
  }

  /**
   * Adds a listener for campaign state changes.
   */
  public addChangeListener(listener: () => void): void {
    this.listeners.add(listener);
  }

  /**
   * Removes a listener for campaign state changes.
   */
  public removeChangeListener(listener: () => void): void {
    this.listeners.delete(listener);
  }

  /**
   * Notifies all listeners of a campaign state change.
   */
  private notifyListeners(): void {
    this.listeners.forEach((listener) => listener());
  }

  /**
   * Returns the current cloud synchronization status.
   */
  public getSyncStatus(): string {
    if (this.storage.getSyncStatus) {
      return this.storage.getSyncStatus();
    }
    return "local-only";
  }

  /**
   * Resets the campaign state, effectively deleting the current campaign.
   */
  public reset(): void {
    this.state = null;
    this.storage.save(STORAGE_KEY, null);
    this.storage.remove(LEGACY_STORAGE_KEY);
  }

  /**
   * Deletes the campaign save from storage.
   */
  public deleteSave(): void {
    this.state = null;
    this.loadResult = { status: "empty" };
    this.storage.remove(STORAGE_KEY);
    this.storage.remove(LEGACY_STORAGE_KEY);
  }

  /**
   * Starts a new campaign with the given seed and difficulty.
   */
  public startNewCampaign(config: {
    seed: number;
    difficulty: string;
    overrides?: CampaignOverrides | boolean;
    mapGeneratorType?: MapGeneratorType;
    mapGrowthRate?: number;
  } | number, argDifficulty?: string, argOverrides?: CampaignOverrides | boolean, argMapGen?: MapGeneratorType, argGrowth?: number): void {
    
    let seed: number;
    let difficulty: string;
    let overrides: CampaignOverrides | boolean | undefined;
    let mapGeneratorType: MapGeneratorType | undefined;
    let mapGrowthRate: number | undefined;

    if (typeof config === "number") {
        seed = config;
        difficulty = argDifficulty || "Standard";
        overrides = argOverrides;
        mapGeneratorType = argMapGen;
        mapGrowthRate = argGrowth;
    } else {
        seed = config.seed;
        difficulty = config.difficulty;
        overrides = config.overrides;
        mapGeneratorType = config.mapGeneratorType;
        mapGrowthRate = config.mapGrowthRate;
    }

    const rules = this.getRulesForDifficulty(difficulty);

    // Incorporate global meta-unlocks
    const metaManager = this.metaManager;
    const metaStats = metaManager.getStats();
    
    // Default skipPrologue from metaStats
    rules.skipPrologue = metaStats.prologueCompleted;

    // Handle overrides
    if (typeof overrides === "object" && overrides !== null) {
      if (overrides.deathRule) rules.deathRule = overrides.deathRule;
      if (overrides.allowTacticalPause !== undefined) rules.allowTacticalPause = overrides.allowTacticalPause;
      if (overrides.mapGeneratorType) rules.mapGeneratorType = overrides.mapGeneratorType;
      if (overrides.scaling !== undefined) rules.difficultyScaling = overrides.scaling;
      if (overrides.scarcity !== undefined) rules.resourceScarcity = overrides.scarcity;
      if (overrides.startingScrap !== undefined) rules.startingScrap = overrides.startingScrap;
      if (overrides.mapGrowthRate !== undefined) rules.mapGrowthRate = overrides.mapGrowthRate;
      if (overrides.baseEnemyCount !== undefined) rules.baseEnemyCount = overrides.baseEnemyCount;
      if (overrides.enemyGrowthPerMission !== undefined) rules.enemyGrowthPerMission = overrides.enemyGrowthPerMission;
      if (overrides.economyMode) rules.economyMode = overrides.economyMode;
      if (overrides.skipPrologue !== undefined) rules.skipPrologue = overrides.skipPrologue;
      if (overrides.customSeed !== undefined) rules.customSeed = overrides.customSeed;
    } else if (typeof overrides === "boolean") {
      rules.allowTacticalPause = overrides;
    }

    // Manual arguments take ultimate priority
    if (mapGeneratorType) rules.mapGeneratorType = mapGeneratorType;
    if (mapGrowthRate !== undefined) rules.mapGrowthRate = mapGrowthRate;

    const prng = new PRNG(seed);
    const initialRoster = RosterManager.generateInitialRoster(prng, metaStats.unlockedArchetypes);

    const nodes = SectorMapGenerator.generate({
      seed: rules.customSeed ?? seed,
      rankCount: Math.ceil(6 / rules.mapGrowthRate) + 1,
      rules
    });

    this.state = {
      version: "1.0.0",
      saveVersion: 1,
      seed,
      rules,
      status: "Active",
      scrap: rules.startingScrap,
      intel: 0,
      roster: initialRoster,
      nodes,
      currentNodeId: null,
      history: [],
      currentSector: 1,
      lastModifiedAt: Date.now(),
      unlockedArchetypes: metaStats.unlockedArchetypes ?? [],
      unlockedItems: [],
    };
    this.loadResult = { status: "loaded", migrated: false };

    this.save();
  }

  public getRulesForDifficulty(difficulty: string): GameRules {
    return rulesForDifficulty(difficulty);
  }

  public getAvailableNodes(): CampaignNode[] {
    if (!this.state) return [];
    return this.state.nodes.filter(n => n.status === "Accessible");
  }

  /**
   * May the player select or launch this node? Only while the campaign runs,
   * and only a node that is accessible (not spent, passed by or still hidden).
   */
  public canEnterNode(nodeId: string): boolean {
    return (
      this.state?.status === "Active" &&
      this.state.nodes.some(
        (n) => n.id === nodeId && n.status === "Accessible",
      )
    );
  }

  /** Makes `nodeId` the current node. Returns false if it was refused. */
  public selectNode(nodeId: string): boolean {
    if (!this.state || !this.canEnterNode(nodeId)) return false;

    this.state.currentNodeId = nodeId;
    this.save();
    return true;
  }

  public processMissionResult(report: MissionReport): MissionOutcome {
    return this.reconcileMission(report);
  }

  public reconcileMission(report: MissionReport): MissionOutcome {
    if (!this.state) return "Ignored";

    const outcome = MissionReconciler.reconcile(this.state, report);
    // Nothing was earned or spent, so there is nothing to record or save.
    if (outcome === "Ignored" || outcome === "Retry") return outcome;

    // Record globally
    const won = report.result === "Won";
    const casualties = report.soldierResults 
        ? report.soldierResults.filter(r => r.status === "Dead").length
        : 0;

    this.metaManager.recordMissionResult({
      kills: report.aliensKilled,
      casualties,
      won,
      scrapGained: report.scrapGained,
      intelGained: report.intelGained
    });

    this.save();
    return outcome;
  }

  public canAffordRecruit(): boolean {
    return this.state !== null && this.state.scrap >= CAMPAIGN_DEFAULTS.RECRUIT_COST;
  }

  public canAffordRevive(): boolean {
    return this.state !== null && this.state.scrap >= CAMPAIGN_DEFAULTS.REVIVE_COST;
  }

  public canAffordHeal(): boolean {
    return this.state !== null && this.state.scrap >= CAMPAIGN_DEFAULTS.HEAL_COST;
  }

  /** Is there room for another living soldier? The dead take no place. */
  public hasRosterSpace(): boolean {
    return this.state !== null && RosterManager.hasSpace(this.state);
  }

  public recruitSoldier(archetypeId: string, cost: number = CAMPAIGN_DEFAULTS.RECRUIT_COST): string | null {
    if (this.state?.status !== "Active" || this.state.scrap < cost) return null;

    const prng = new PRNG(this.state.seed + this.state.roster.length);
    const soldierId = RosterManager.recruitSoldier(this.state, archetypeId, prng);
    this.save();
    return soldierId;
  }

  public reviveSoldier(soldierId: string): boolean {
    if (this.state?.status !== "Active") return false;
    const success = RosterManager.reviveSoldier(this.state, soldierId);
    if (success) this.save();
    return success;
  }

  public assignEquipment(soldierId: string, equipment: Partial<CampaignSoldier["equipment"]>): void {
    if (!this.state) return;
    RosterManager.updateSoldierEquipment(this.state, soldierId, equipment);
    this.save();
  }

  public updateSoldierEquipment(soldierId: string, equipment: Partial<CampaignSoldier["equipment"]>): void {
    this.assignEquipment(soldierId, equipment);
  }

  public renameSoldier(soldierId: string, newName: string): void {
    if (!this.state) return;
    if (!newName) throw new Error("Invalid name.");
    RosterManager.renameSoldier(this.state, soldierId, newName);
    this.save();
  }

  public healSoldier(soldierId: string, cost: number = CAMPAIGN_DEFAULTS.HEAL_COST): boolean {
    if (this.state?.status !== "Active" || this.state.scrap < cost) return false;
    const success = RosterManager.healSoldier(this.state, soldierId, cost);
    if (success) this.save();
    return success;
  }

  /**
   * Can the player pay this for gear or supplies? Not if the money is what
   * stands between an unfit squad and the next soldier in the field.
   */
  public canSpend(amount: number): boolean {
    if (!this.state || !(amount >= 0) || this.state.scrap < amount) {
      return false;
    }
    return canStillFieldSoldier({
      ...this.state,
      scrap: this.state.scrap - amount,
    });
  }

  public spendScrap(amount: number): void {
    if (!this.state) return;
    if (isNaN(amount) || amount < 0) {
      throw new Error(`Invalid scrap amount: ${amount}`);
    }
    if (this.state.scrap < amount) throw new Error("Insufficient scrap");
    if (!this.canSpend(amount)) {
      throw new Error("These Credits are needed to field a soldier");
    }
    this.state.scrap -= amount;
    this.save();
  }

  public refundScrap(amount: number): void {
    if (!this.state) return;
    if (isNaN(amount) || amount < 0) {
      throw new Error(`Invalid scrap amount: ${amount}`);
    }
    this.state.scrap += amount;
    this.save();
  }

  public applyEventChoice(nodeId: string, choice: import("@src/shared/campaign_types").EventChoice, prng: import("@src/shared/PRNG").PRNG): { text: string; ambush: boolean; applied: boolean } {
    if (!this.state || !this.canEnterNode(nodeId)) {
      return { text: "", ambush: false, applied: false };
    }
    const em = new EventManager();
    const result = em.applyEventChoice({ state: this.state, nodeId, choice, prng });
    this.endIfBankrupt(this.state);
    this.save();
    return { ...result, applied: true };
  }

  /** Spends a shop or event node. Returns false if it was refused. */
  public advanceCampaignWithoutMission(nodeId: string, scrapGained: number, intelGained: number): boolean {
    if (!this.state || !this.canEnterNode(nodeId)) return false;
    MissionReconciler.advanceCampaignWithoutMission(this.state, nodeId, scrapGained, intelGained);
    this.endIfBankrupt(this.state);
    this.save();
    return true;
  }

  private endIfBankrupt(state: CampaignState): void {
    if (MissionReconciler.checkBankruptcy(state)) {
      state.status = "Defeat";
    }
  }
}
