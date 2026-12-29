import type { GameRules, MissionReport } from "@src/shared/campaign_types";
import { CAMPAIGN_DEFAULTS } from "@src/engine/config/CampaignDefaults";
import { SoldierWidget } from "@src/renderer/ui/SoldierWidget";
import type { GameClient } from "@src/client/GameClient";
import { UnitStyle } from "@src/shared/types";
import { ReplayController } from "@src/renderer/controllers/ReplayController";
import type { InputDispatcher } from "@src/renderer/InputDispatcher";
import type { ThemeManager } from "@src/renderer/ThemeManager";
import type { AssetManager } from "@src/renderer/visuals/AssetManager";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { BaseScreen } from "./BaseScreen";

/** What a lost campaign mission leads to under the campaign's rules. */
export interface CampaignLoss {
  ending: "retry" | "squad" | "campaign";
  deathRule: GameRules["deathRule"];
}

export interface DebriefScreenConfig {
  containerId: string;
  gameClient: GameClient;
  themeManager: ThemeManager;
  assetManager: AssetManager;
  inputDispatcher: InputDispatcher;
  onContinue: () => void;
  getReturnLabel?: (report: MissionReport) => string;
  onExport?: () => void;
}

export class DebriefScreen extends BaseScreen {
  private gameClient: GameClient;
  private themeManager: ThemeManager;
  private assetManager: AssetManager;
  private onContinue: () => void;
  private getReturnLabel?: (report: MissionReport) => string;
  private rescuedInPrologue = false;
  private onExport?: () => void;
  private report: MissionReport | null = null;
  private replayController: ReplayController;
  private canvas: HTMLCanvasElement | null = null;
  private playbackBtn: HTMLButtonElement | null = null;
  private progressFill: HTMLElement | null = null;
  private scrubber: HTMLInputElement | null = null;
  private unitStyle: UnitStyle = UnitStyle.TacticalIcons;
  private outcomeRecorded = true;
  private squadRestored = false;
  private loss?: CampaignLoss;

  constructor(config: DebriefScreenConfig) {
    super(config.containerId, config.inputDispatcher, "debrief");
    this.gameClient = config.gameClient;
    this.themeManager = config.themeManager;
    this.assetManager = config.assetManager;
    this.onContinue = config.onContinue;
    this.getReturnLabel = config.getReturnLabel;
    this.onExport = config.onExport;
    this.replayController = new ReplayController({
      gameClient: this.gameClient,
      themeManager: this.themeManager,
      assetManager: this.assetManager,
      onProgressUpdate: (progress) => {
        if (this.progressFill) {
          this.progressFill.style.width = `${progress}%`;
        }
        if (this.scrubber) {
          this.scrubber.value = progress.toString();
        }
        this.updatePlaybackUI();
      },
    });
  }

  public setReport(report: MissionReport) {
    this.report = report;
  }

  public getReport(): MissionReport | null {
    return this.report;
  }

  /** The report, unless it stands in for an outcome nobody recorded. */
  public getRecordedReport(): MissionReport | undefined {
    return this.outcomeRecorded ? (this.report ?? undefined) : undefined;
  }

  public override show(
    report?: MissionReport,
    unitStyle: UnitStyle = UnitStyle.TacticalIcons,
    outcomeRecorded = true,
    squadRestored = false,
    loss?: CampaignLoss,
    rescuedInPrologue = false,
  ) {
    if (report) {
      this.report = report;
      this.outcomeRecorded = outcomeRecorded;
      this.squadRestored = squadRestored;
      this.loss = loss;
      this.rescuedInPrologue = rescuedInPrologue;
    }
    if (!this.report) {
      throw new Error("DebriefScreen: report not set.");
    }
    this.unitStyle = unitStyle;

    // Start replay before rendering to ensure ReplayController speed is set
    this.replayController.startReplay(this.report.timeSpent);
    
    super.show();
    this.render();

    if (this.canvas) {
      this.replayController.setRenderer(this.canvas, this.unitStyle);
    }
    this.updatePlaybackUI();
  }

  public override hide() {
    this.replayController.destroy();
    super.hide();
    this.canvas = null;
    this.playbackBtn = null;
    this.progressFill = null;
  }

  public isVisible(): boolean {
    return this.container.style.display === "flex";
  }

  private updatePlaybackUI() {
    if (this.playbackBtn) {
      const isPaused = this.replayController.getIsPaused();
      this.playbackBtn.textContent = isPaused ? t(I18nKeys.screen.debrief.play) : t(I18nKeys.screen.debrief.pause);
    }

    const currentSpeed = this.replayController.getTargetScale();
    this.container.querySelectorAll(".replay-speed-btn").forEach((btn) => {
      const speed = parseFloat(btn.textContent || "0");
      if (speed === currentSpeed) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });
  }

  private render() {
    if (!this.report) return;

    const isWon = this.report.result === "Won";

    this.container.innerHTML = "";
    this.container.className = "screen debrief-screen";
    this.container.style.display = "flex";

    const debriefContainer = document.createElement("div");
    debriefContainer.className = "debrief-container";
    this.container.appendChild(debriefContainer);

    // --- Left Pane: Summary ---
    const summary = document.createElement("div");
    summary.className = "debrief-summary";
    debriefContainer.appendChild(summary);

    // Header (Fixed)
    const headerSection = document.createElement("div");
    headerSection.className = "flex-col flex-shrink-0";
    
    // The VIP is no member of the squad (voidlock-gfqiv).
    const squad = this.report.soldierResults.filter((r) => !r.isVip);
    // A loss someone came out of is no total loss (voidlock-pynjh).
    const someoneLeft = squad.some((r) => r.extracted || r.status !== "Dead");
    const gotOut = squad.filter((r) => r.extracted).length;

    const header = document.createElement("h1");
    header.textContent = isWon
      ? t(I18nKeys.screen.debrief.header_success)
      : t(someoneLeft || this.squadRestored ? I18nKeys.screen.debrief.header_partial : I18nKeys.screen.debrief.header_failed);
    header.className = `debrief-header ${isWon ? "success" : "failed"}`;
    if (!this.outcomeRecorded) {
      header.textContent = t(I18nKeys.screen.debrief.header_unknown);
      header.className = "debrief-header";
    }
    headerSection.appendChild(header);

    const subHeader = document.createElement("div");
    subHeader.textContent = isWon
      ? t(squad.length > 0 && !someoneLeft
          ? I18nKeys.screen.debrief.subheader_success_no_survivors
          : I18nKeys.screen.debrief.subheader_success)
      : someoneLeft
        ? t(I18nKeys.screen.debrief.subheader_partial, { count: gotOut })
        : t(I18nKeys.screen.debrief.subheader_failed);
    if (!isWon && this.squadRestored) {
      subHeader.textContent = t(I18nKeys.screen.debrief.subheader_restored);
    }
    if (!this.outcomeRecorded) {
      subHeader.textContent = t(I18nKeys.screen.debrief.subheader_unknown);
    }
    subHeader.className = "debrief-subheader";
    headerSection.appendChild(subHeader);
    summary.appendChild(headerSection);

    // Scrollable Content
    const scrollContent = document.createElement("div");
    scrollContent.className = "scroll-content";
    summary.appendChild(scrollContent);

    // Stats
    const statsPanel = this.createPanel(t(I18nKeys.screen.summary.operational_statistics));
    statsPanel.innerHTML += `
      <div class="debrief-stat-row">
        <span>${t(I18nKeys.screen.debrief.biologicals_neutralized)}</span>
        <span style="color:var(--color-hive); font-weight:bold;">${this.report.aliensKilled}</span>
      </div>
      <div class="debrief-stat-row">
        <span>${t(I18nKeys.screen.debrief.operational_time)}</span>
        <span style="color:var(--color-accent); font-weight:bold;">${(this.report.timeSpent / 1000).toFixed(1)}s</span>
      </div>
      <div class="debrief-resource-section">
        <div class="debrief-resource-row">
          <span>${t(I18nKeys.screen.debrief.credits_recovered)}</span>
          <span style="color:var(--color-primary); font-weight:bold;">+${this.report.scrapGained}</span>
        </div>
        <div class="debrief-resource-row">
          <span>${t(I18nKeys.screen.debrief.intel_gathered)}</span>
          <span style="color:var(--color-accent); font-weight:bold;">+${this.report.intelGained}</span>
        </div>
      </div>
    `;
    if (this.outcomeRecorded) scrollContent.appendChild(statsPanel);

    // Squad
    const squadPanel = this.createPanel(t(I18nKeys.screen.debrief.asset_integrity_report));
    squad.forEach((res) => {
      if (this.outcomeRecorded) {
        // A restored squad still says who fell and who was left behind.
        const restoredAfter =
          isWon || !this.squadRestored
            ? undefined
            // An abort writes off those still inside, whom nothing killed.
            : res.status === "Dead" && (res.killedBy || res.extracted !== false)
              ? "killed"
              : res.extracted === false
                ? "left"
                : undefined;
        squadPanel.appendChild(
          SoldierWidget.render(res, { context: "debrief", restoredAfter }),
        );
        return;
      }
      // Who was there is known; what became of them is not.
      const row = document.createElement("div");
      row.className = "debrief-stat-row";
      row.textContent = res.name ?? res.soldierId;
      squadPanel.appendChild(row);
    });
    if (this.rescuedInPrologue) {
      const note = document.createElement("p");
      note.className = "debrief-loss-note";
      note.textContent = t(I18nKeys.tutorial.prologue.rescue_text);
      squadPanel.appendChild(note);
    }
    scrollContent.appendChild(squadPanel);

    // The VIP's fate is the escort objective, separate from the squad.
    const vip = this.report.soldierResults.find((result) => result.isVip);
    if (vip && this.outcomeRecorded) {
      const vipPanel = this.createPanel(t(I18nKeys.mission.type.escort_vip));
      const status = document.createElement("p");
      status.textContent = t(vip.extracted
        ? I18nKeys.screen.debrief.vip_extracted
        : vip.status === "Dead" ? I18nKeys.screen.debrief.vip_dead : I18nKeys.screen.debrief.vip_inside);
      vipPanel.appendChild(status);
      scrollContent.appendChild(vipPanel);
    }

    // What the loss cost, above the figures (voidlock-w8yvd).
    if (this.outcomeRecorded && !isWon && this.loss) {
      const dead = squad.filter((r) => r.status === "Dead");
      scrollContent.prepend(this.createLossPanel(this.loss, dead.map((r) => r.name ?? r.soldierId)));
    }

    // Footer (Fixed)
    const footer = document.createElement("div");
    footer.className = "debrief-footer flex-shrink-0";

    const continueBtn = document.createElement("button");
    continueBtn.textContent =
      this.getReturnLabel?.(this.report) ?? t(I18nKeys.screen.debrief.return);
    continueBtn.className = "debrief-button";
    continueBtn.dataset.action = "debrief-return";

    continueBtn.addEventListener("click", () => this.onContinue());
    footer.appendChild(continueBtn);

    // A mission given up before it began has nothing to show.
    if (this.report.nodeId === "custom" && this.report.timeSpent > 0 && this.replayController.hasReplay()) {
      const replayBtn = document.createElement("button");
      replayBtn.textContent = t(I18nKeys.screen.debrief.analyze);
      replayBtn.className = "debrief-button";
      replayBtn.addEventListener("click", () => {
        this.replayController.restart();
        this.updatePlaybackUI();
        this.canvas?.scrollIntoView?.({ block: "nearest" });
      });
      footer.appendChild(replayBtn);
    }

    if (this.onExport) {
      const exportFn = this.onExport;
      const exportBtn = document.createElement("button");
      exportBtn.textContent = t(I18nKeys.screen.debrief.export);
      exportBtn.className = "debrief-button secondary";
      exportBtn.addEventListener("click", () => exportFn());
      footer.appendChild(exportBtn);
    }

    summary.appendChild(footer);

    // --- Right Pane: Replay Viewport ---
    const replayViewport = document.createElement("div");
    replayViewport.className = "debrief-replay-viewport";
    debriefContainer.appendChild(replayViewport);

    const canvasContainer = document.createElement("div");
    canvasContainer.className = "debrief-replay-canvas-container";
    replayViewport.appendChild(canvasContainer);

    this.canvas = document.createElement("canvas");
    canvasContainer.appendChild(this.canvas);

    // Playback Controls
    const controls = document.createElement("div");
    controls.className = "replay-controls";
    replayViewport.appendChild(controls);

    this.playbackBtn = document.createElement("button");
    this.playbackBtn.className = "replay-btn";
    this.updatePlaybackUI();
    this.playbackBtn.addEventListener("click", () => {
      this.replayController.togglePause();
      this.updatePlaybackUI();
    });
    controls.appendChild(this.playbackBtn);

    const loopBtn = document.createElement("button");
    loopBtn.className = "replay-btn";
    loopBtn.textContent = t(I18nKeys.screen.debrief.loop_off);
    loopBtn.addEventListener("click", () => {
      const isLooping = loopBtn.classList.toggle("active");
      this.replayController.setLooping(isLooping);
      loopBtn.textContent = isLooping ? t(I18nKeys.screen.debrief.loop_on) : t(I18nKeys.screen.debrief.loop_off);
    });
    controls.appendChild(loopBtn);

    // Speed Selector
    const speedGroup = document.createElement("div");
    speedGroup.className = "replay-speed-group";
    controls.appendChild(speedGroup);

    [1, 2, 5, 10].forEach((speed) => {
      const btn = document.createElement("button");
      btn.className = "replay-speed-btn";
      if (this.replayController.getTargetScale() === speed)
        btn.classList.add("active");
      btn.textContent = `${speed}x`;
      btn.addEventListener("click", () => {
        this.replayController.setPlaybackSpeed(speed);
        speedGroup
          .querySelectorAll(".replay-speed-btn")
          .forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      });
      speedGroup.appendChild(btn);
    });

    // Progress Bar
    const progressContainer = document.createElement("div");
    progressContainer.className = "replay-progress-container";
    controls.appendChild(progressContainer);

    const track = document.createElement("div");
    track.className = "replay-progress-track";
    progressContainer.appendChild(track);

    this.progressFill = document.createElement("div");
    this.progressFill.className = "replay-progress-fill";
    progressContainer.appendChild(this.progressFill);

    this.scrubber = document.createElement("input");
    this.scrubber.type = "range";
    this.scrubber.className = "replay-scrubber";
    this.scrubber.min = "0";
    this.scrubber.max = "100";
    this.scrubber.step = "0.1";
    this.scrubber.value = "0";
    this.scrubber.addEventListener("input", () => {
      if (this.scrubber) {
        this.replayController.seek(parseFloat(this.scrubber.value));
      }
    });
    progressContainer.appendChild(this.scrubber);
  }

  /** The rule in the wizard's own words, then who it applies to. */
  private createLossPanel(loss: CampaignLoss, dead: string[]): HTMLElement {
    const rules = I18nKeys.screen.campaign.wizard;
    const panel = this.createPanel(t(I18nKeys.screen.debrief.loss_title));
    panel.classList.add("debrief-loss-panel");
    const line = (text: string) => {
      const p = document.createElement("p");
      p.textContent = text;
      panel.appendChild(p);
    };
    line(t({ retry: rules.rule_loss_retry, squad: rules.rule_loss_squad, campaign: rules.rule_loss_campaign }[loss.ending]));
    // A retried mission costs nothing, so there is nobody to name.
    if (loss.ending === "retry") return panel;
    if (dead.length === 0) {
      line(t(I18nKeys.screen.debrief.loss_none));
      return panel;
    }
    line(t(I18nKeys.screen.debrief.loss_dead, { names: dead.join(", ") }));
    if (loss.ending === "squad") {
      if (loss.deathRule === "Clone") {
        line(t(rules.rule_death_revive, { cost: CAMPAIGN_DEFAULTS.REVIVE_COST }));
      } else {
        line(t(loss.deathRule === "Iron" ? rules.rule_death_permanent : rules.rule_death_return));
      }
    }
    return panel;
  }

  private createPanel(title: string): HTMLElement {
    const panel = document.createElement("div");
    panel.className = "debrief-panel";

    const h2 = document.createElement("h2");
    h2.textContent = title;
    h2.className = "stat-label debrief-panel-title";
    panel.appendChild(h2);

    return panel;
  }
}
