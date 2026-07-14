import type { MetaManager } from "@src/renderer/campaign/MetaManager";
import type { InputDispatcher } from "@src/renderer/InputDispatcher";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { BaseScreen } from "./BaseScreen";

export interface StatisticsScreenConfig {
  containerId: string;
  metaManager: MetaManager;
  inputDispatcher: InputDispatcher;
}

export class StatisticsScreen extends BaseScreen {
  private metaManager: MetaManager;

  constructor(config: StatisticsScreenConfig) {
    super(config.containerId, config.inputDispatcher, "statistics");
    this.metaManager = config.metaManager;
  }

  public override show() {
    super.show();
    this.render();
  }

  private render() {
    const stats = this.metaManager.getStats();

    this.container.innerHTML = "";
    this.container.className = "screen screen-centered flex-col align-center p-20 atmospheric-bg bg-station";
    this.container.style.display = "flex";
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
    h1.textContent = t(I18nKeys.screen.statistics.title);
    h1.style.letterSpacing = "4px";
    h1.style.color = "var(--color-primary)";
    h1.style.flexShrink = "0";
    h1.style.marginBottom = "20px";
    contentWrapper.appendChild(h1);

    const scrollContainer = document.createElement("div");
    scrollContainer.className = "scroll-content w-full flex-col align-center";
    contentWrapper.appendChild(scrollContainer);

    const statsGrid = document.createElement("div");
    statsGrid.className = "flex-col gap-10 p-20";
    statsGrid.style.background = "var(--color-surface-elevated)";
    statsGrid.style.border = "1px solid var(--color-border-strong)";
    statsGrid.style.width = "100%";
    statsGrid.style.maxWidth = "400px";
    scrollContainer.appendChild(statsGrid);

    const createStatRow = (
      label: string,
      value: string | number,
      color?: string,
    ) => {
      const row = document.createElement("div");
      row.className = "stats-row flex-row justify-between w-full gap-10";
      row.style.flexWrap = "wrap";

      const labelSpan = document.createElement("span");
      labelSpan.textContent = `${label  }:`;
      labelSpan.style.color = "var(--color-text-dim)";
      labelSpan.style.minWidth = "120px"; // Ensure label doesn't get too squashed

      const valueSpan = document.createElement("span");
      valueSpan.textContent = value.toString();
      if (color) valueSpan.style.color = color;
      valueSpan.style.marginLeft = "auto"; // Push value to the right even if wrapped

      row.appendChild(labelSpan);
      row.appendChild(valueSpan);
      return row;
    };

    // Campaigns
    statsGrid.appendChild(this.createHeader(t(I18nKeys.screen.statistics.header_campaigns)));
    statsGrid.appendChild(
      createStatRow(t(I18nKeys.screen.statistics.stat_total_started), stats.totalCampaignsStarted),
    );
    statsGrid.appendChild(
      createStatRow(
        t(I18nKeys.screen.statistics.stat_expeditions_won),
        stats.campaignsWon,
        "var(--color-primary)",
      ),
    );
    statsGrid.appendChild(
      createStatRow(
        t(I18nKeys.screen.statistics.stat_expeditions_lost),
        stats.campaignsLost,
        "var(--color-error)",
      ),
    );

    statsGrid.appendChild(document.createElement("br"));

    // Combat
    statsGrid.appendChild(this.createHeader(t(I18nKeys.screen.statistics.header_combat)));
    statsGrid.appendChild(
      createStatRow(
        t(I18nKeys.screen.statistics.stat_total_xeno_purged),
        stats.totalKills,
        "var(--color-warning)",
      ),
    );
    statsGrid.appendChild(
      createStatRow(
        t(I18nKeys.screen.statistics.stat_total_casualties),
        stats.totalCasualties,
        "var(--color-error)",
      ),
    );
    statsGrid.appendChild(
      createStatRow(t(I18nKeys.screen.statistics.stat_missions_played), stats.totalMissionsPlayed),
    );
    statsGrid.appendChild(
      createStatRow(
        t(I18nKeys.screen.statistics.stat_missions_won),
        stats.totalMissionsWon,
        "var(--color-primary)",
      ),
    );

    statsGrid.appendChild(document.createElement("br"));

    // Economy
    statsGrid.appendChild(this.createHeader(t(I18nKeys.screen.statistics.header_economy)));
    statsGrid.appendChild(
      createStatRow(
        t(I18nKeys.screen.statistics.stat_total_credits_recovered),
        stats.totalScrapEarned.toLocaleString(),
        "var(--color-primary)",
      ),
    );
  }

  private createHeader(text: string) {
    const header = document.createElement("div");
    header.textContent = text;
    header.style.fontSize = "0.8em";
    header.style.color = "var(--color-accent)";
    header.style.borderBottom = "1px solid var(--color-border)";
    header.style.marginBottom = "5px";
    header.style.paddingBottom = "2px";
    header.style.marginTop = "5px";
    return header;
  }
}
