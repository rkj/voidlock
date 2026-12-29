import { isTouchScreen } from "@src/renderer/utils/isTouchScreen";
import { missionBriefing } from "@src/renderer/i18n/missionBriefing";
import type { CampaignManager } from "@src/renderer/campaign/CampaignManager";
import type { CampaignNode, CampaignState } from "@src/shared/campaign_types";
import type { ThemeManager } from "@src/renderer/ThemeManager";
import type { ModalService } from "@src/renderer/ui/ModalService";
import type { CampaignRefusalReason } from "@src/engine/campaign/CampaignLoader";
import { NewCampaignWizard } from "./campaign/NewCampaignWizard";
import type { InputDispatcher } from "@src/renderer/InputDispatcher";
import { sectorCount, sectorLabel } from "@src/renderer/campaign/sectorNumber";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { BaseScreen } from "./BaseScreen";

export interface CampaignScreenConfig {
  containerId: string;
  campaignManager: CampaignManager;
  metaManager: import("@src/renderer/campaign/MetaManager").MetaManager;
  themeManager: ThemeManager;
  inputDispatcher: InputDispatcher;
  modalService: ModalService;
  onNodeSelect: (node: CampaignNode) => void;
  onMainMenu: () => void;
  onCampaignStart?: () => void;
  onShowSummary?: () => void;
}

function canReadStorage(): boolean {
  try {
    localStorage.getItem("voidlock_campaign_v1");
    return true;
  } catch {
    return false;
  }
}

/** Why the stored campaign was not loaded, in the player's words. */
function refusalNotice(reason: CampaignRefusalReason): string {
  const reasons: Record<CampaignRefusalReason, string> = {
    unreadable: I18nKeys.screen.campaign.refused.unreadable,
    "not-a-campaign": I18nKeys.screen.campaign.refused.not_a_campaign,
    "unsupported-version": I18nKeys.screen.campaign.refused.unsupported_version,
    invalid: I18nKeys.screen.campaign.refused.invalid,
    "no-route": I18nKeys.screen.campaign.refused.no_route,
    "no-soldiers": I18nKeys.screen.campaign.refused.no_soldiers,
  };
  return `${t(I18nKeys.screen.campaign.refused.title)} ${t(reasons[reason])}`;
}

export class CampaignScreen extends BaseScreen {
  private manager: CampaignManager;
  private metaManager: import("@src/renderer/campaign/MetaManager").MetaManager;
  private themeManager: ThemeManager;
  private modalService: ModalService;
  private onNodeSelect: (node: CampaignNode) => void;
  private onMainMenu: () => void;
  private onCampaignStart?: () => void;
  private onShowSummary?: () => void;
  private wizard: NewCampaignWizard | null = null;

  private resizeTimer: ReturnType<typeof setTimeout> | null = null;

  private onResize = () => {
    if (this.container.style.display === "none") return;
    // Debounce: a full re-render per raw resize event is expensive.
    if (this.resizeTimer !== null) clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => {
      this.resizeTimer = null;
      // Only a campaign's screens are laid out from the viewport. The wizard
      // reflows by CSS, and rebuilding it would reset the player's choices.
      if (this.container.style.display !== "none" && this.manager.getState()) {
        this.render();
      }
    }, 150);
  };

  constructor(config: CampaignScreenConfig) {
    super(config.containerId, config.inputDispatcher, "campaign");
    this.manager = config.campaignManager;
    this.metaManager = config.metaManager;
    this.themeManager = config.themeManager;
    this.modalService = config.modalService;
    this.onNodeSelect = config.onNodeSelect;
    this.onMainMenu = config.onMainMenu;
    this.onCampaignStart = config.onCampaignStart;
    this.onShowSummary = config.onShowSummary;

    window.addEventListener("resize", this.onResize);
  }

  public override show() {
    super.show();
    this.render();
  }

  // The sector map is a 2D spatial layout: arrow navigation must work on
  // both axes (Spec 8.3), not just vertically (voidlock-ypujs).
  protected override getNavigationOrientation(): "vertical" | "horizontal" | "both" {
    return "both";
  }


  private render() {
    this.container.innerHTML = "";
    this.container.className =
      "screen campaign-screen flex-col relative h-full w-full";
    this.container.style.overflowY = "hidden";

    const state = this.manager.getState();
    if (!state) {
      this.renderNoCampaign();
      return;
    }

    if (state.status === "Victory") {
      this.container.innerHTML = `<div class="flex-col align-center justify-center h-full">
        <h1 style="color:var(--color-primary)">${t(I18nKeys.screen.summary.contract_success)}</h1>
        <button class="primary-button" id="btn-victory-summary" style="height: 32px; padding: 0 30px; display: flex; align-items: center; font-size: 0.9em;">${t(I18nKeys.screen.summary.view_summary)}</button>
      </div>`;
      const btn = this.container.querySelector("#btn-victory-summary");
      if (btn)
        btn.addEventListener("click", () => {
          if (this.onShowSummary) this.onShowSummary();
        });
      return;
    }

    if (state.status === "Defeat") {
      this.container.innerHTML = `<div class="flex-col align-center justify-center h-full">
        <h1 style="color:var(--color-error)">${t(I18nKeys.screen.summary.contract_terminated)}</h1>
        <button class="primary-button" style="background-color:var(--color-error); height: 32px; padding: 0 30px; display: flex; align-items: center; font-size: 0.9em;" id="btn-defeat-summary">${t(I18nKeys.screen.summary.view_summary)}</button>
      </div>`;
      const btn = this.container.querySelector("#btn-defeat-summary");
      if (btn)
        btn.addEventListener("click", () => {
          if (this.onShowSummary) this.onShowSummary();
        });
      return;
    }

    // Map Viewport
    const viewport = document.createElement("div");
    viewport.className = "campaign-map-viewport";

    // Dynamic background from manifest
    const bgUrl = this.themeManager.getAssetUrl("bg_station");
    if (bgUrl) {
      viewport.style.setProperty("--campaign-bg", `url("${bgUrl}")`);
    }

    // Grain effect
    const grain = document.createElement("div");
    grain.className = "grain";
    viewport.appendChild(grain);

    // Scanline effect
    const scanline = document.createElement("div");
    scanline.className = "scanline";
    viewport.appendChild(scanline);

    this.container.appendChild(viewport);
    this.renderMap(viewport, state);

    // Terminate Contract button (Subtle, in the corner)
    const abandonBtn = document.createElement("button");
    abandonBtn.textContent = t(I18nKeys.screen.campaign.terminate_contract);
    abandonBtn.className = "text-button abandon-button";
    abandonBtn.dataset.id = "btn-abandon";
    abandonBtn.style.position = "absolute";
    abandonBtn.style.bottom = "20px";
    abandonBtn.style.right = "20px";
    abandonBtn.style.fontSize = "0.7em";
    // The map art runs under the button: it needs its own ground to be read.
    abandonBtn.style.background = "var(--color-surface-elevated)";
    abandonBtn.addEventListener("click", () => {
      void (async () => {
        if (
          await this.modalService.confirm(
            t(I18nKeys.screen.campaign.abandon_confirm),
          )
        ) {
          this.manager.deleteSave();
          this.render();
        }
      })();
    });
    this.container.appendChild(abandonBtn);
  }

  private renderNoCampaign() {
    const load = this.manager.getLoadResult();
    // Where the browser denies storage there is no save to protect or replace,
    // though reading it "fails" all the same (voidlock-phsu4).
    const refused =
      load.status === "refused" && canReadStorage() ? load.reason : null;
    this.wizard = new NewCampaignWizard(this.container, {
      metaStats: this.metaManager.getStats(),
      notice: refused ? refusalNotice(refused) : undefined,
      onStartCampaign: (seed, difficulty, overrides) => {
        const start = () => {
          this.manager.startNewCampaign({ seed, difficulty, overrides });
          if (this.onCampaignStart) this.onCampaignStart();
          this.render();
        };
        if (!refused) {
          start();
          return;
        }
        // Starting replaces the save that was refused (voidlock-ph82z).
        void this.modalService
          .confirm(t(I18nKeys.screen.campaign.refused.replace_confirm))
          .then((confirmed) => {
            if (confirmed) start();
          });
      },
      onBack: () => this.onMainMenu(),
    });
    this.wizard.render();
  }

  private renderMap(container: HTMLElement, state: CampaignState) {
    const nodes = state.nodes;
    const totalSectors = sectorCount(nodes);
    const viewportWidth = container.clientWidth;
    const viewportHeight = container.clientHeight;

    const isMobile = viewportWidth < 768;
    const paddingX = 80;
    const paddingY = 60;

    // Use 800x600 as the reference size for current node positions (from SectorMapGenerator)
    const refWidth = 800;
    const refHeight = 600;

    let targetWidth = viewportWidth - paddingX * 2;
    let targetHeight = viewportHeight - paddingY * 2;

    if (isMobile) {
      // On mobile, ensure horizontal scrolling if it's too cramped
      const minRankSpacing = 160;
      targetWidth = Math.max(targetWidth, totalSectors * minRankSpacing);
      // Keep height fitting the viewport (minus padding)
      targetHeight = Math.max(targetHeight, 400); // Ensure some minimum height
    } else {
        // Desktop: fill viewport but don't shrink too small
        targetWidth = Math.max(targetWidth, 600);
        targetHeight = Math.max(targetHeight, 400);
    }

    const scaleX = targetWidth / refWidth;
    const scaleY = targetHeight / refHeight;

    const mapContent = document.createElement("div");
    mapContent.className = "campaign-map-content";
    mapContent.style.position = "relative";
    mapContent.style.width = `${targetWidth + paddingX * 2}px`;
    mapContent.style.height = `${targetHeight + paddingY * 2}px`;
    mapContent.style.minWidth = "100%";
    mapContent.style.minHeight = "100%";
    container.appendChild(mapContent);

    // Canvas for connections
    const canvas = document.createElement("canvas");
    canvas.style.position = "absolute";
    canvas.style.top = "0";
    canvas.style.left = "0";
    canvas.style.zIndex = "5"; // Below nodes
    canvas.style.pointerEvents = "none";
    mapContent.appendChild(canvas);

    // Initial call after a tick to ensure layout
    setTimeout(() => {
      canvas.width = mapContent.scrollWidth;
      canvas.height = mapContent.scrollHeight;
      this.drawConnections(canvas, nodes, scaleX, scaleY, paddingX, paddingY);
    }, 0);

    nodes.forEach((node) => {
      mapContent.appendChild(this.createNodeElement(node, state, totalSectors, scaleX, scaleY, paddingX, paddingY));
    });

    // Auto-focus current node (Spec 8.3)
    if (state.currentNodeId) {
      setTimeout(() => {
        const currentEl = mapContent.querySelector(`[data-id="${state.currentNodeId}"]`) as HTMLElement;
        if (currentEl) {
          // Where the map overflows, as on a phone, the current node sits left
          // of the middle so that the next ones show.
          container.scrollLeft = currentEl.offsetLeft - container.clientWidth * 0.2;
          container.scrollTop = currentEl.offsetTop + currentEl.offsetHeight / 2 - container.clientHeight / 2;
          try {
            currentEl.focus({ preventScroll: true });
          } catch {
            currentEl.focus();
          }
        }
      }, 100);
    }
  }

  /** The node the player has got to: the last one completed. */
  private standsOn(state: CampaignState): string | null {
    const current = state.nodes.find((n) => n.id === state.currentNodeId);
    if (current?.status !== "Accessible") return state.currentNodeId;
    return state.history?.at(-1)?.nodeId ?? null;
  }

  private createNodeElement(
    node: CampaignNode,
    state: CampaignState,
    totalSectors: number,
    scaleX: number,
    scaleY: number,
    paddingX: number,
    paddingY: number,
  ): HTMLElement {
    // A node chosen but not completed, as after a failed mission, is still to
    // be done: the player stands on the one before it.
    const isPending =
      state.currentNodeId === node.id && node.status === "Accessible";
    const stands = this.standsOn(state);
    const isCurrent = stands === node.id;
    const nodeEl = document.createElement("div");
    nodeEl.className = `campaign-node ${node.status.toLowerCase()} ${node.type.toLowerCase()}`;
    if (isCurrent) nodeEl.classList.add("current");
    if (isPending) nodeEl.classList.add("pending");
    
    // Scale position
    const posX = node.position.x * scaleX + paddingX;
    const posY = node.position.y * scaleY + paddingY;
    
    nodeEl.style.left = `${posX}px`;
    nodeEl.style.top = `${posY}px`;
    nodeEl.dataset.id = node.id;
    nodeEl.setAttribute("data-focus-id", `campaign-node-${node.id}`);
    const nodeTitle = t(I18nKeys.screen.campaign.node_tooltip, {
      type: t(I18nKeys.screen.campaign.node_type[node.type]),
    });
    nodeEl.title = `${sectorLabel(node.rank + 1, totalSectors)} — ${nodeTitle}`;
    const briefing = missionBriefing(node);
    if (briefing) nodeEl.title = `${nodeEl.title} — ${briefing}`;
    nodeEl.tabIndex = node.status === "Accessible" || isCurrent ? 0 : -1;

    // Boss nodes are larger (Spec 8.1.1)
    if (node.type === "Boss") {
        nodeEl.style.width = "60px";
        nodeEl.style.height = "60px";
        nodeEl.style.marginLeft = "-8px"; // Center relative to 44px
        nodeEl.style.marginTop = "-8px";
    }

    const icon = document.createElement("div");
    icon.className = "node-icon";
    // Icon size is 28px per spec
    icon.appendChild(this.createNodeIcon(node.type, 28));
    nodeEl.appendChild(icon);

    if (isCurrent) {
      const indicator = document.createElement("div");
      indicator.style.position = "absolute";
      indicator.style.top = node.type === "Boss" ? "-36px" : "-28px";
      indicator.style.left = "50%";
      indicator.style.transform = "translateX(-50%)";
      indicator.style.width = "28px";
      indicator.style.height = "28px";
      indicator.style.color = "var(--color-accent)";
      // Pulsing ship/marker icon (triangle for now, but 28px)
      indicator.appendChild(
        this.createSVG({ pathData: "M12 21l-12-18h24z", width: 28, height: 28 }),
      );
      indicator.style.filter = "drop-shadow(0 0 10px var(--color-accent))";
      indicator.style.zIndex = "10";
      indicator.classList.add("pulse-animation");
      nodeEl.appendChild(indicator);
    }

    if (isPending) {
      const caption = document.createElement("span");
      caption.className = "node-caption";
      caption.textContent = t(I18nKeys.screen.campaign.node_pending);
      nodeEl.appendChild(caption);
      nodeEl.title = `${nodeEl.title} — ${caption.textContent}`;
    }

    const showLoot = node.bonusLootCount > 0;
    if (showLoot) {
      nodeEl.appendChild(this.createLootPips(node.bonusLootCount));
    }

    if (node.status === "Accessible") {
      nodeEl.addEventListener("click", () => void this.enterNode(node, nodeEl.title));
      nodeEl.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          void this.enterNode(node, nodeEl.title);
          e.preventDefault();
        }
      };
    }

    return nodeEl;
  }

  /**
   * A finger has no tooltip, so on a touch screen the same words come first
   * (voidlock-j8t1k).
   */
  private async enterNode(node: CampaignNode, about: string) {
    if (isTouchScreen() && !(await this.askToEnter(about))) return;
    this.onNodeSelect(node);
  }

  private async askToEnter(about: string): Promise<boolean> {
    return !!(await this.modalService.show({
      title: t(I18nKeys.screen.campaign.enter_node),
      message: about,
      buttons: [
        {
          label: t(I18nKeys.common.cancel),
          isCancel: true,
          onClick: (modal) => modal.close(false),
        },
        {
          label: t(I18nKeys.common.ok),
          isPrimary: true,
          onClick: (modal) => modal.close(true),
        },
      ],
    }));
  }

  private createLootPips(count: number): HTMLElement {
    const pipsContainer = document.createElement("div");
    pipsContainer.className = "pips-container flex-row justify-center";
    pipsContainer.title = t(I18nKeys.screen.campaign.node_bonus_loot, {
      count,
      plural: count > 1 ? "s" : "",
    });
    pipsContainer.style.position = "absolute";
    pipsContainer.style.bottom = "-12px";
    pipsContainer.style.width = "100%";
    pipsContainer.style.gap = "2px";
    pipsContainer.style.pointerEvents = "none";
    pipsContainer.style.zIndex = "11";
    for (let i = 0; i < count; i++) {
      const pip = document.createElement("span");
      pip.className = "loot-pip";
      pip.style.display = "flex";
      pip.style.width = "12px";
      pip.style.height = "12px";
      pip.appendChild(this.createLootIcon());
      pip.style.filter = "drop-shadow(0 0 3px var(--color-loot-pip-shadow))";
      pipsContainer.appendChild(pip);
    }
    return pipsContainer;
  }

  private createSVG(params: {
    pathData: string;
    width: number;
    height: number;
    stroke?: string;
    fill?: string;
  }): SVGElement {
    const { pathData, width, height, stroke = "currentColor", fill = "none" } = params;
    const svgNamespace = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNamespace, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", width.toString());
    svg.setAttribute("height", height.toString());
    svg.setAttribute("fill", fill);
    svg.setAttribute("stroke", stroke);
    svg.setAttribute("stroke-width", "2");

    svg.style.width = `${width}px`;
    svg.style.height = `${height}px`;
    svg.style.display = "block";

    const path = document.createElementNS(svgNamespace, "path");
    path.setAttribute("d", pathData);
    svg.appendChild(path);

    return svg;
  }

  private createNodeIcon(type: string, size: number = 28): SVGElement | Text {
    let path = "";
    switch (type) {
      case "Combat":
        // Crossed Swords (Spec 8.1.1)
        path = "M20 2l-2 2-6 6 2 2 6-6 2-2zM4 2l2-2 16 16-2 2zM4 22l-2-2 16-16 2 2z"; // Simplified crossed lines
        break;
      case "Elite":
        // Skull (Spec 8.1.1)
        path = "M12 2a7 7 0 00-7 7c0 3 2 5 2 5s0 3 2 5h6c2-2 2-5 2-5s2-2 2-5a7 7 0 00-7-7zm-3 5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm6 0a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM9 16h6v2H9v-2z";
        break;
      case "Boss":
        // Crown (Spec 8.1.1)
        path = "M5 22h14l2-12-4 3-5-7-5 7-4-3 2 12z";
        break;
      case "Shop":
        // Shopping bag (Spec 8.1.1)
        path = "M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4H6zM3 6h18M16 10a4 4 0 01-8 0";
        break;
      case "Event":
        // Question mark in circle (Spec 8.1.1)
        path = "M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3M12 17h.01";
        const svg = this.createSVG({ pathData: path, width: size, height: size });
        const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        circle.setAttribute("cx", "12");
        circle.setAttribute("cy", "12");
        circle.setAttribute("r", "10");
        svg.insertBefore(circle, svg.firstChild);
        return svg;
      default:
        return document.createTextNode("?");
    }

    if (path) {
      return this.createSVG({ pathData: path, width: size, height: size });
    }

    return document.createTextNode("?");
  }

  private createLootIcon(): SVGElement {
    const svgNamespace = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNamespace, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "12");
    svg.setAttribute("height", "12");
    svg.setAttribute("fill", "var(--color-warning)");
    svg.setAttribute("stroke", "none");

    svg.style.width = "12px";
    svg.style.height = "12px";
    svg.style.display = "block";

    const path1 = document.createElementNS(svgNamespace, "path");
    path1.setAttribute("d", "M21 8l-9-4-9 4v8l9 4 9-4V8z");
    svg.appendChild(path1);

    const path2 = document.createElementNS(svgNamespace, "path");
    path2.setAttribute("d", "M3 8l9 4 9-4");
    svg.appendChild(path2);

    const path3 = document.createElementNS(svgNamespace, "path");
    path3.setAttribute("d", "M12 20V12");
    svg.appendChild(path3);

    return svg;
  }

  private drawConnections(
    canvas: HTMLCanvasElement,
    nodes: CampaignNode[],
    scaleX: number,
    scaleY: number,
    paddingX: number,
    paddingY: number,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Resolve CSS variables for canvas
    const colorActive = this.themeManager.getColor("--color-connection-active");
    const colorCleared = this.themeManager.getColor("--color-connection-cleared");
    const colorDefault = this.themeManager.getColor("--color-connection-default");

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    nodes.forEach((node) => {
      node.connections.forEach((connId) => {
        const target = nodes.find((n) => n.id === connId);
        if (target) {
          ctx.beginPath();
          
          const startX = node.position.x * scaleX + paddingX + 22;
          const startY = node.position.y * scaleY + paddingY + 22;
          const endX = target.position.x * scaleX + paddingX + 22;
          const endY = target.position.y * scaleY + paddingY + 22;
          
          ctx.moveTo(startX, startY);

          // Cubic Bezier for smooth curves between ranks (Spec 8.1.1)
          const cpX1 = startX + (endX - startX) / 2;
          const cpY1 = startY;
          const cpX2 = startX + (endX - startX) / 2;
          const cpY2 = endY;
          
          if (ctx.bezierCurveTo) {
            ctx.bezierCurveTo(cpX1, cpY1, cpX2, cpY2, endX, endY);
          } else {
            // Fallback for jsdom/headless environments without full canvas support
            ctx.lineTo(endX, endY);
          }

          if (node.status === "Cleared" && target.status === "Accessible") {
            ctx.strokeStyle = colorActive;
            ctx.setLineDash([]);
            ctx.lineWidth = 2.5;
          } else if (node.status === "Cleared" && target.status === "Cleared") {
            ctx.strokeStyle = colorCleared;
            ctx.setLineDash([]);
            ctx.lineWidth = 2;
          } else {
            ctx.strokeStyle = colorDefault;
            ctx.setLineDash([6, 4]); // Dash spec [6, 4]
            ctx.lineWidth = 1.5;
          }

          ctx.stroke();
        }
      });
    });
  }
}
