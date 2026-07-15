import type { MetaManager } from "@src/renderer/campaign/MetaManager";
import type { InputDispatcher } from "@src/renderer/InputDispatcher";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { BaseScreen } from "./BaseScreen";

export interface EngineeringScreenConfig {
  containerId: string;
  metaManager: MetaManager;
  inputDispatcher: InputDispatcher;
  onUpdate: () => void;
}

export class EngineeringScreen extends BaseScreen {
  private metaManager: MetaManager;
  private onUpdate: () => void;

  // Store i18n keys, not translated strings: translation happens in render()
  // so a locale switch is picked up on the next render.
  private readonly unlockables = {
    archetypes: [
      {
        id: "heavy",
        cost: 50,
        descriptionKey: I18nKeys.units.archetype.desc.heavy,
      },
      {
        id: "sniper",
        cost: 100,
        descriptionKey: I18nKeys.units.archetype.desc.sniper,
      },
      {
        id: "demolitionist",
        cost: 75,
        descriptionKey: I18nKeys.units.archetype.desc.demolitionist,
      },
    ],
    items: [
      {
        id: "autocannon",
        cost: 50,
        descriptionKey: I18nKeys.units.item.desc.autocannon,
      },
      {
        id: "stimpack",
        cost: 25,
        descriptionKey: I18nKeys.units.item.desc.stimpack,
      },
      {
        id: "scanner",
        cost: 40,
        descriptionKey: I18nKeys.units.item.desc.scanner,
      },
      {
        id: "heavy_plate",
        cost: 60,
        descriptionKey: I18nKeys.units.item.desc.heavy_plate,
      },
      {
        id: "flamer",
        cost: 50,
        descriptionKey: I18nKeys.units.item.desc.flamer,
      },
    ],
  };

  constructor(config: EngineeringScreenConfig) {
    super(config.containerId, config.inputDispatcher, "engineering");
    this.metaManager = config.metaManager;
    this.onUpdate = config.onUpdate;
  }

  public override show() {
    super.show();
    this.render();
  }

  public isVisible(): boolean {
    return this.container.style.display === "flex";
  }

  private render() {
    const stats = this.metaManager.getStats();
    const intel = stats.currentIntel;
    const unlockedArchetypes = stats.unlockedArchetypes;
    const unlockedItems = stats.unlockedItems;

    this.container.innerHTML = "";
    this.container.className =
      "screen screen-centered flex-col p-20 atmospheric-bg bg-station";
    this.container.style.overflowY = "hidden";

    // Grain effect
    const grain = document.createElement("div");
    grain.className = "grain";
    this.container.appendChild(grain);

    // Scanline effect
    const scanline = document.createElement("div");
    scanline.className = "scanline";
    this.container.appendChild(scanline);

    // Content Wrapper (to ensure it's above grain/scanline)
    const contentWrapper = document.createElement("div");
    contentWrapper.className = "flex-col align-center w-full h-full relative";
    contentWrapper.style.zIndex = "10";
    this.container.appendChild(contentWrapper);

    const h1 = document.createElement("h1");
    h1.textContent = t(I18nKeys.screen.engineering.title);
    h1.style.letterSpacing = "4px";
    h1.style.color = "var(--color-primary)";
    h1.style.flexShrink = "0";
    h1.style.marginBottom = "20px";
    contentWrapper.appendChild(h1);

    const intelDisplay = document.createElement("div");
    intelDisplay.className = "intel-display flex-row align-center gap-10";
    intelDisplay.style.background = "var(--color-surface-elevated)";
    intelDisplay.style.padding = "10px 20px";
    intelDisplay.style.border = "1px solid var(--color-accent)";
    intelDisplay.style.flexShrink = "0";
    intelDisplay.style.marginBottom = "20px";
    intelDisplay.innerHTML = `
      <span style="color: var(--color-text-dim); font-size: 0.8em;">${t(I18nKeys.screen.engineering.persistent_intel)}</span>
      <span style="color: var(--color-accent); font-weight: bold; font-size: 1.2em;">${intel}</span>
    `;
    contentWrapper.appendChild(intelDisplay);

    const scrollContainer = document.createElement("div");
    scrollContainer.className = "scroll-content w-full flex-col align-center";
    contentWrapper.appendChild(scrollContainer);

    const grid = document.createElement("div");
    grid.className = "engineering-grid flex-col gap-20 w-full";
    grid.style.maxWidth = "800px";
    scrollContainer.appendChild(grid);

    // --- Archetypes Section ---
    const archHeader = document.createElement("h3");
    archHeader.textContent = t(I18nKeys.screen.engineering.unit_archetypes);
    archHeader.style.borderBottom = "1px solid var(--color-border)";
    archHeader.style.paddingBottom = "5px";
    archHeader.style.color = "var(--color-text-dim)";
    grid.appendChild(archHeader);

    const archList = document.createElement("div");
    archList.className = "flex-col gap-10";

    this.unlockables.archetypes.forEach((arch) => {
      const isUnlocked = unlockedArchetypes.includes(arch.id);
      archList.appendChild(
        this.createUnlockCard(
          t("units.archetype." + arch.id),
          t(arch.descriptionKey),
          { cost: arch.cost, isUnlocked, canAfford: intel >= arch.cost, onUnlock: () => this.handleUnlockArchetype(arch.id, arch.cost) },
        ),
      );
    });
    grid.appendChild(archList);

    // --- Equipment Section ---
    const itemHeader = document.createElement("h3");
    itemHeader.textContent = t(I18nKeys.screen.engineering.advanced_equipment);
    itemHeader.style.marginTop = "20px";
    itemHeader.style.borderBottom = "1px solid var(--color-border)";
    itemHeader.style.paddingBottom = "5px";
    itemHeader.style.color = "var(--color-text-dim)";
    grid.appendChild(itemHeader);

    const itemList = document.createElement("div");
    itemList.className = "flex-col gap-10";

    this.unlockables.items.forEach((item) => {
      const isUnlocked = unlockedItems.includes(item.id);
      const name = t("units.item." + item.id);
      itemList.appendChild(
        this.createUnlockCard(
          name,
          t(item.descriptionKey),
          { cost: item.cost, isUnlocked, canAfford: intel >= item.cost, onUnlock: () => this.handleUnlockItem(item.id, item.cost) },
        ),
      );
    });
    grid.appendChild(itemList);
  }

  private createUnlockCard(
    name: string,
    desc: string,
    params: { cost: number; isUnlocked: boolean; canAfford: boolean; onUnlock: () => void },
  ): HTMLElement {
    const { cost, isUnlocked, canAfford, onUnlock } = params;
    const card = document.createElement("div");
    card.className = `unlock-card card p-15 flex-row justify-between align-center ${isUnlocked ? "unlocked" : ""}`;
    card.style.background = isUnlocked
      ? "var(--color-unlock-card-bg)"
      : "var(--color-surface-elevated)";
    card.style.border = `1px solid ${isUnlocked ? "var(--color-success)" : "var(--color-border)"}`;
    card.style.opacity = !isUnlocked && !canAfford ? "0.7" : "1.0";

    const left = document.createElement("div");
    left.className = "flex-col gap-5";
    left.innerHTML = `
      <div style="font-weight: bold; color: ${isUnlocked ? "var(--color-success)" : "var(--color-primary)"};">${name}</div>
      <div style="font-size: 0.8em; color: var(--color-text-dim); max-width: 500px;">${desc}</div>
    `;
    card.appendChild(left);

    const right = document.createElement("div");
    if (isUnlocked) {
      right.innerHTML = `<span style="color: var(--color-success); font-weight: bold; font-size: 0.8em;">${t(I18nKeys.screen.engineering.unlocked)}</span>`;
    } else {
      const btn = document.createElement("button");
      btn.className = canAfford ? "primary-button" : "back-button disabled";
      btn.style.width = "120px";
      btn.innerHTML = `<span style="font-size: 0.8em;">${t(I18nKeys.screen.engineering.unlock)} (${cost})</span>`;
      btn.disabled = !canAfford;
      btn.onclick = onUnlock;
      right.appendChild(btn);
    }
    card.appendChild(right);

    return card;
  }

  private handleUnlockArchetype(id: string, cost: number) {
    try {
      this.metaManager.unlockArchetype(id, cost);
      this.render();
      this.onUpdate();
    } catch (e) {
      console.error(e);
    }
  }

  private handleUnlockItem(id: string, cost: number) {
    try {
      this.metaManager.unlockItem(id, cost);
      this.render();
      this.onUpdate();
    } catch (e) {
      console.error(e);
    }
  }
}
