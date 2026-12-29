import { isTouchScreen } from "@src/renderer/utils/isTouchScreen";
import type { GameState, Objective, Unit } from "@src/shared/types";
import { UnitState, MissionType } from "@src/shared/types";
import type { MenuController } from "@src/renderer/MenuController";
import { MenuRenderer } from "@src/renderer/ui/MenuRenderer";
import { Icons } from "@src/renderer/Icons";
import { StatDisplay } from "@src/renderer/ui/StatDisplay";
import { SoldierWidget } from "@src/renderer/ui/SoldierWidget";
import { MathUtils } from "@src/shared/utils/MathUtils";
import { MapUtils } from "@src/shared/utils/MapUtils";
import { isCellVisible } from "@src/shared/VisibilityUtils";
import type { UIBinder } from "@src/renderer/ui/UIBinder";
import { getCurrentLocale, t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { enemyDescription, enemyName } from "@src/renderer/i18n/enemyName";
import { ConfigManager } from "@src/renderer/ConfigManager";
import { enemyMapIcon } from "@src/renderer/visuals/enemyIcon";

/**
 * Deployed from HUDManager as part of ADR 0052.
 * All panels follow Title Case standard for labels and headers.
 */

export class MobileControlsPanel {
  constructor(
    private callbacks: {
      onAbortMission: () => void;
      getBinder: () => UIBinder;
    }
  ) {}

  public update(container: HTMLElement, options: { title: string; speedLabel: string }) {
    let controlsDiv = container.querySelector(".mission-controls") as HTMLElement;
    if (!controlsDiv) {
      controlsDiv = document.createElement("div");
      controlsDiv.className = "mission-controls mobile-only";
      controlsDiv.innerHTML = `
        <h3 class="game-over-panel-title">${options.title}</h3>
        <div class="control-group" style="border:none; padding-top:0; display: flex; flex-direction: column; gap: 10px;">
          <label style="margin-top:0;">${options.speedLabel} <span class="mobile-speed-value" data-bind-text="settings" data-bind-transform="speedText">1.0x</span></label>
          <input type="range" class="mobile-speed-slider" min="0" max="100" step="1" value="50" data-bind-value="settings.targetTimeScale" data-bind-transform="speedSlider" data-bind-min="settings.allowTacticalPause|minSpeedValue">
          <button class="mobile-abort-button back-button" style="width: 100%; margin: 10px 0 0 0;">${t(I18nKeys.hud.abort_operation)}</button>
        </div>
      `;
      const abortBtn = controlsDiv.querySelector(".mobile-abort-button") as HTMLButtonElement;
      if (abortBtn) {
        abortBtn.addEventListener("click", () => this.callbacks.onAbortMission());
      }

      // After the deployment summary, if any: deploying comes first.
      container.appendChild(controlsDiv);

      this.callbacks.getBinder().initialize(container);
    }
  }
}

export class DeploymentPanel {
  private lastDeploymentHash = "";
  private mobileControls: MobileControlsPanel;

  constructor(
    private callbacks: {
      onDeployUnit: (unitId: string, x: number, y: number) => void;
      onStartMission: () => void;
      onAbortMission: () => void;
      onUnitClick: (unit: Unit) => void;
      getCurrentState: () => GameState | null;
      getBinder: () => UIBinder;
      getSelectedUnitId: () => string | null;
    }
  ) {
    this.mobileControls = new MobileControlsPanel({
      onAbortMission: this.callbacks.onAbortMission,
      getBinder: this.callbacks.getBinder
    });
  }

  public update(container: HTMLElement, state: GameState) {
    let deploymentDiv = container.querySelector(".deployment-summary") as HTMLElement;

    if (!deploymentDiv) {
      container.innerHTML = "";
      // The new list is empty, so it must be filled even if the squad is unchanged.
      this.lastDeploymentHash = "";
      deploymentDiv = document.createElement("div");
      deploymentDiv.className = "deployment-summary";

      const title = document.createElement("h2");
      title.textContent = t(I18nKeys.hud.deployment_phase);
      title.className = "deployment-title";
      deploymentDiv.appendChild(title);

      const desc = document.createElement("p");
      // Standard Title Case: prepositions and articles are lowercase unless first/last
      // A finger neither clicks nor double-clicks (voidlock-bkc7c).
      desc.textContent = t(
        isTouchScreen() ? I18nKeys.hud.deployment_desc_touch : I18nKeys.hud.deployment_desc,
      );
      desc.className = "deployment-desc";
      deploymentDiv.appendChild(desc);

      const squadList = document.createElement("div");
      squadList.className = "deployment-squad-list";
      deploymentDiv.appendChild(squadList);

      const autoFillBtn = document.createElement("button");
      autoFillBtn.id = "btn-autofill-deployment";
      autoFillBtn.dataset.focusId = "btn-autofill-deployment";
      autoFillBtn.textContent = t(I18nKeys.hud.auto_fill);
      autoFillBtn.className = "menu-button";
      autoFillBtn.style.width = "100%";
      autoFillBtn.style.marginBottom = "10px";
      autoFillBtn.addEventListener("click", () => {
        const s = this.callbacks.getCurrentState();
        if (!s) return;
        const soldiers = s.units.filter((u) => u.archetypeId !== "vip");
        const allSpawns = s.map.squadSpawns ?? (s.map.squadSpawn ? [s.map.squadSpawn] : []);
        if (allSpawns.length === 0) return;
        // Those already placed stay where the player put them.
        const placed = soldiers.filter((u) => u.isDeployed !== false);
        const free = allSpawns.filter(
          (spawn) => !placed.some((u) => MathUtils.sameCellPosition(u.pos, spawn)),
        );
        const spawns = free.length > 0 ? free : allSpawns;
        soldiers.filter((u) => u.isDeployed === false).forEach((u, idx) => {
           const spawn = spawns[idx % spawns.length];
           this.callbacks.onDeployUnit(u.id, spawn.x + 0.5, spawn.y + 0.5);
        });
      });

      const startBtn = document.createElement("button");
      startBtn.id = "btn-start-mission";
      startBtn.dataset.focusId = "btn-start-mission";
      startBtn.textContent = t(I18nKeys.hud.start_mission);
      startBtn.className = "primary-button";
      startBtn.style.width = "100%";
      startBtn.style.marginBottom = "8px";
      startBtn.addEventListener("click", () => this.callbacks.onStartMission());

      deploymentDiv.appendChild(autoFillBtn);
      deploymentDiv.appendChild(startBtn);

      const startHint = document.createElement("p");
      startHint.className = "deployment-start-hint";
      deploymentDiv.appendChild(startHint);
      container.appendChild(deploymentDiv);

      autoFillBtn.focus();
    }

    // Operation Controls (Speed Slider for mobile) during deployment
    this.mobileControls.update(container, {
      title: t(I18nKeys.hud.operation_controls),
      speedLabel: t(I18nKeys.hud.terminal_speed)
    });

    const units = state.units.filter((u) => u.archetypeId !== "vip");
    const selectedUnitId = this.callbacks.getSelectedUnitId();
    const currentHash = `${units.map(u => `${u.id}:${u.isDeployed}`).join("|")  }:${selectedUnitId}`;
    
    const squadList = deploymentDiv.querySelector(".deployment-squad-list") as HTMLElement;
    if (squadList && currentHash !== this.lastDeploymentHash) {
      this.lastDeploymentHash = currentHash;
      const existingIds = new Set<string>(units.map(u => u.id));

      units.forEach((u) => {
        let item = squadList.querySelector(`[data-unit-id="${u.id}"]`) as HTMLButtonElement;
        if (!item) {
          item = document.createElement("button");
          item.id = `keyboard-id-${u.id}`;
          item.dataset.unitId = u.id;
          item.dataset.focusId = `keyboard-id-${u.id}`;
          item.draggable = true;
          // A finger is followed by DeploymentDragController, which the
          // browser's own drag would cut off.
          item.addEventListener("pointerdown", (e) => {
            item.draggable = e.pointerType !== "touch";
          });
          // What the map's drop handler reads.
          item.addEventListener("dragstart", (e) => {
            e.dataTransfer?.setData("application/voidlock-unit", JSON.stringify({ id: u.id }));
          });
          squadList.appendChild(item);
        }

        const isPlaced = u.isDeployed !== false;
        SoldierWidget.update(item, u, {
          context: "roster",
          onClick: () => this.callbacks.onUnitClick(u),
          onDoubleClick: () => {
            if (!isPlaced) {
              const s = this.callbacks.getCurrentState();
              if (!s) return;
              const spawn = this.findNextEmptySpawn(s);
              if (spawn) this.callbacks.onDeployUnit(u.id, spawn.x + 0.5, spawn.y + 0.5);
            }
          },
        });

        item.id = `keyboard-id-${u.id}`;
        const baseClasses = ["deployment-unit-item", "clickable", "soldier-widget", "soldier-item", "soldier-widget-roster", "menu-item", "keyboard-tab-target"];
        baseClasses.forEach(cls => item.classList.add(cls));
        
        if (u.id === selectedUnitId) item.classList.add("selected", "active");

        const statusSpan = item.querySelector(".roster-item-status") as HTMLElement;
        if (statusSpan) {
          statusSpan.textContent = isPlaced ? t(I18nKeys.hud.deployed) : t(I18nKeys.hud.pending);
          statusSpan.style.color = isPlaced ? "var(--color-success)" : "var(--color-warning)";
        }
      });

      Array.from(squadList.children).forEach((child) => {
        const id = (child as HTMLElement).dataset.unitId;
        if (id && !existingIds.has(id)) squadList.removeChild(child);
      });
    }

    const startBtn = deploymentDiv.querySelector("#btn-start-mission") as HTMLButtonElement;
    if (startBtn) {
      const aliveUnits = state.units.filter((u) => u.archetypeId !== "vip" && u.state !== UnitState.Extracted && u.hp > 0);
      const deployedUnits = aliveUnits.filter((u) => u.isDeployed !== false);
      const allDeployed = deployedUnits.length === aliveUnits.length;
      const allOnValidTiles = deployedUnits.every((u) => {
        const cell = MathUtils.toCellCoord(u.pos);
        return MapUtils.isValidSpawnPoint(state.map, cell);
      });
      startBtn.disabled = !allDeployed || !allOnValidTiles;
      startBtn.classList.toggle("disabled", startBtn.disabled);

      // With everyone placed there is nothing left for Auto-Fill to do.
      const autoFill = deploymentDiv.querySelector("#btn-autofill-deployment") as HTMLButtonElement | null;
      if (autoFill) {
        const hadFocus = document.activeElement === autoFill;
        autoFill.disabled = allDeployed;
        autoFill.classList.toggle("disabled", allDeployed);
        if (hadFocus && allDeployed && !startBtn.disabled) startBtn.focus();
      }

      const hint = deploymentDiv.querySelector(".deployment-start-hint");
      const missing = aliveUnits.length - deployedUnits.length;
      const why = !allDeployed
        ? t(I18nKeys.hud.start_blocked_unplaced, { count: missing })
        : !allOnValidTiles ? t(I18nKeys.hud.start_blocked_tiles) : "";
      if (hint && hint.textContent !== why) hint.textContent = why;
    }
  }

  private findNextEmptySpawn(state: GameState): { x: number; y: number } | null {
    const spawns = state.map?.squadSpawns ?? (state.map?.squadSpawn ? [state.map.squadSpawn] : []);
    for (const spawn of spawns) {
      if (!state.units.some(u => u.isDeployed !== false && MathUtils.sameCellPosition(u.pos, spawn))) return spawn;
    }
    return spawns.length > 0 ? spawns[0] : null;
  }
}

export class CommandMenuPanel {
  private lastMenuHtml = "";
  private hintIndex: string | null = null;
  private mobileControls: MobileControlsPanel;

  constructor(
    private callbacks: {
      menuController: MenuController;
      onMenuInput: (key: string, shiftHeld?: boolean) => void;
      onAbortMission: () => void;
      getBinder: () => UIBinder;
    }
  ) {
    this.mobileControls = new MobileControlsPanel({
      onAbortMission: this.callbacks.onAbortMission,
      getBinder: this.callbacks.getBinder
    });
  }

  public update(container: HTMLElement, state: GameState) {
    this.mobileControls.update(container, {
      title: t(I18nKeys.hud.mission_controls),
      speedLabel: t(I18nKeys.hud.game_speed)
    });

    let menuDiv = container.querySelector(".command-menu") as HTMLElement;
    if (!menuDiv) {
      menuDiv = document.createElement("div");
      menuDiv.className = "command-menu";
      menuDiv.setAttribute("role", "menu");
      menuDiv.addEventListener("click", (e) => {
        const target = e.target as HTMLElement;
        // A disabled entry is passed on too: the controller answers with why.
        const pressed = target.closest(".menu-item.clickable, .menu-item[data-reason]") as HTMLElement;
        if (pressed) {
          const idxStr = pressed.dataset.index;
          if (idxStr !== undefined) this.callbacks.onMenuInput(idxStr, e.shiftKey);
        }
      });
      const hint = (e: Event, entering: boolean) => {
        const entry = (e.target as HTMLElement).closest<HTMLElement>(".menu-item[data-reason]");
        if (!entry) return;
        this.hintIndex = entering ? entry.dataset.index ?? null : null;
        this.showHint(menuDiv);
      };
      menuDiv.addEventListener("pointerover", (e) => hint(e, true));
      menuDiv.addEventListener("pointerout", (e) => hint(e, false));
      menuDiv.addEventListener("focusin", (e) => hint(e, true));
      menuDiv.addEventListener("focusout", (e) => hint(e, false));
      container.appendChild(menuDiv);
      this.lastMenuHtml = "";
    }


    const menuRenderState = this.callbacks.menuController.getRenderableState(state);
    const menuHtml = MenuRenderer.renderMenu(menuRenderState);

    if (menuHtml !== this.lastMenuHtml) {
      menuDiv.innerHTML = menuHtml;
      this.lastMenuHtml = menuHtml;
      this.showHint(menuDiv);
    }
  }

  /** The hint line says why the entry pointed at is disabled. */
  private showHint(menuDiv: HTMLElement) {
    const line = menuDiv.querySelector<HTMLElement>(".menu-footer-text");
    if (!line) return;
    const reason = this.hintIndex === null
      ? undefined
      : menuDiv.querySelector<HTMLElement>(`.menu-item[data-reason][data-index="${this.hintIndex}"]`)?.dataset.reason;
    line.textContent = reason ?? line.dataset.footer ?? "";
  }

  public reset() {
    this.lastMenuHtml = "";
  }
}

export class ObjectivesPanel {
  private lastHash: string | null = null;

  public update(container: HTMLElement, state: GameState) {
    let objectivesDiv = container.querySelector(".objectives-status") as HTMLElement;
    if (!objectivesDiv) {
      objectivesDiv = document.createElement("div");
      objectivesDiv.className = "objectives-status";
      objectivesDiv.innerHTML = `<h3>${t(I18nKeys.hud.objectives_title)}</h3><div class='obj-list'></div>`;
      container.appendChild(objectivesDiv);
      this.lastHash = null;
    }
    const list = objectivesDiv.querySelector(".obj-list") as HTMLElement;
    if (list) {
      const data = this.getObjectivesData(state);
      const hash = JSON.stringify(data);
      if (hash !== this.lastHash) {
        list.innerHTML = data.map((d) => `
          <p class="obj-row" data-obj-id="${d.id}">
            <span class="obj-icon" style="color:${d.color};" title="${this.getLocalizedObjectiveState(d.state)}">${d.icon}</span>
            <span class="obj-text">${d.text}</span>
          </p>
        `).join("");
        this.lastHash = hash;
      }
    }
  }

  private getLocalizedObjectiveState(state: string): string {
    switch (state) {
      case "Completed": return t(I18nKeys.hud.objective_completed);
      case "Failed": return t(I18nKeys.hud.objective_failed);
      case "Pending": return t(I18nKeys.hud.objective_pending);
      default: return state;
    }
  }

  public getObjectivesData(state: GameState) {
    const showCoords = state.settings.debugOverlayEnabled;
    const data: { id: string; icon: string; color: string; text: string; state: string }[] = [];
    for (const group of this.groupByKind(state.objectives, showCoords)) {
      data.push(this.objectiveRow(group, showCoords, data.length));
    }
    if (state.map?.extraction && !state.objectives.some((o) => o.kind === "Escort")) {
      const livingSquad = state.units.filter((u) => u.state !== UnitState.Dead);
      const extractedCount = livingSquad.filter((u) => u.state === UnitState.Extracted).length;
      const totalUnits = livingSquad.length;
      const isCompleted = extractedCount === totalUnits && totalUnits > 0;
      const wonWithoutSurvivors = state.status === "Won" &&
        state.units.length > 0 && totalUnits === 0;
      const locStr = showCoords && state.map.extraction
        ? ` at (${state.map.extraction.x},${state.map.extraction.y})`
        : "";
      data.push({
        id: "extraction",
        icon: isCompleted ? "✔" : wonWithoutSurvivors ? "✘" : "○",
        color: isCompleted
          ? "var(--color-success)"
          : wonWithoutSurvivors ? "var(--color-danger)" : "var(--color-text-muted)",
        text: wonWithoutSurvivors
          ? t(I18nKeys.screen.debrief.subheader_success_no_survivors)
          : `${t(I18nKeys.hud.extraction_label)} (${extractedCount}/${totalUnits})${locStr}`,
        state: isCompleted ? "Completed" : wonWithoutSurvivors ? "Failed" : "Pending",
      });
    }
    return data;
  }

  private objectiveRow(group: Objective[], showCoords: boolean, index: number) {
    const [obj] = group;
    const done = group.filter((o) => o.state === "Completed").length;
    const state =
      done === group.length ? "Completed" : group.some((o) => o.state === "Failed") ? "Failed" : "Pending";
    const label = obj.kind ? t(`mission.type.${obj.kind.toLowerCase()}`) : "";
    const count = group.length > 1 ? ` (${done}/${group.length})` : "";
    const coords = obj.targetCell && showCoords ? ` at (${obj.targetCell.x},${obj.targetCell.y})` : "";
    return {
      id: obj.id || `obj-${index}`,
      icon: state === "Completed" ? "✔" : state === "Failed" ? "✘" : "○",
      color:
        state === "Completed" ? "var(--color-success)" : state === "Failed" ? "var(--color-danger)" : "var(--color-text-muted)",
      text: `${label}${count}${coords}`,
      state,
    };
  }

  /**
   * Objectives of one kind read the same, so they share a row with a count. The
   * debug overlay prints where each is, which tells them apart.
   */
  private groupByKind(objectives: Objective[], apart: boolean): Objective[][] {
    if (apart) return objectives.map((o) => [o]);
    const groups = new Map<string, Objective[]>();
    for (const obj of objectives) {
      const group = groups.get(obj.kind) ?? [];
      group.push(obj);
      groups.set(obj.kind, group);
    }
    return [...groups.values()];
  }

  public renderObjectivesList(state: GameState): string {
    const data = this.getObjectivesData(state);
    return data.map((d) => `
      <p class="obj-row">
        <span class="obj-icon" style="color:${d.color};" title="${this.getLocalizedObjectiveState(d.state)}">${d.icon}</span>
        ${d.text}
      </p>
    `).join("");
  }
}

export class EnemyIntelPanel {
  private seenTypes?: Set<string>;
  private lastHash: string | null = null;

  constructor(
    private getAssetUrl?: (logicalName: string) => string | null,
    private announce?: (text: string) => void,
  ) {}

  private announceNewTypes(types: string[]) {
    if (!this.announce || !types.length) return;
    const key = "voidlock_seen_enemy_types";
    if (!this.seenTypes) {
      this.seenTypes = new Set();
      try {
        const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
        if (Array.isArray(saved)) {
          this.seenTypes = new Set(saved.filter((type): type is string => typeof type === "string"));
        }
      } catch {
        // Storage can be unavailable. The session still remembers sightings.
      }
    }

    const notices: string[] = [];
    for (const type of types) {
      if (this.seenTypes.has(type)) continue;
      const description = enemyDescription(type);
      if (!description) continue;
      this.seenTypes.add(type);
      const behavior = description.split(/(?<=\.) /, 1)[0];
      notices.push(t(I18nKeys.enemy.new_contact, { name: enemyName(type), description: behavior }));
    }
    if (!notices.length) return;
    try {
      localStorage.setItem(key, JSON.stringify([...this.seenTypes]));
    } catch {
      // Keep the in-memory set when the profile cannot be written.
    }
    for (const notice of notices) this.announce(notice);
  }

  public update(container: HTMLElement, state: GameState) {
    let intelDiv = container.querySelector(".enemy-intel") as HTMLElement;
    if (!intelDiv) {
      intelDiv = document.createElement("div");
      intelDiv.className = "enemy-intel";
      container.appendChild(intelDiv);
      this.lastHash = null;
    }
    const visibleEnemies = state.enemies.filter((e) => {
      const cell = MathUtils.toCellCoord(e.pos);
      return isCellVisible(state, cell.x, cell.y);
    });
    const hash = [
      getCurrentLocale(),
      ...visibleEnemies.map((e) =>
        [e.type, e.speed, e.accuracy, e.damage, e.fireRate, e.attackRange].join(":"),
      ).sort(),
    ].join("|");

    if (hash === this.lastHash) return;
    this.lastHash = hash;
    const unitStyle = ConfigManager.loadGlobal().unitStyle;

    if (visibleEnemies.length === 0) {
      intelDiv.innerHTML = `<h3>${t(I18nKeys.hud.intel_title)}</h3><p class='intel-empty'>${t(I18nKeys.hud.no_hostiles)}</p>`;
      return;
    }
    const groups: { [type: string]: number } = {};
    visibleEnemies.forEach((e) => { groups[e.type] = (groups[e.type] || 0) + 1; });
    const types = Object.keys(groups).sort((a, b) => enemyName(a).localeCompare(enemyName(b)));
    this.announceNewTypes(types);
    const openTypes = new Set(Array.from(
      intelDiv.querySelectorAll("details[open]"),
      (details) => details.closest<HTMLElement>("[data-type]")?.dataset.type,
    ));
    intelDiv.innerHTML = `<h3>${t(I18nKeys.hud.intel_title)}</h3>${  types.map(type => {
        const e = visibleEnemies.find(en => en.type === type);
        if (!e) return "";
        const fireRateVal = e.fireRate > 0 ? (1000 / e.fireRate).toFixed(1) : "0";
        const description = enemyDescription(type);
        const header = `
          ${enemyMapIcon(type, { unitStyle, getAssetUrl: this.getAssetUrl, hiveImage: Icons.Hive })}
          <strong class="intel-title">${enemyName(type)} x${groups[type]}</strong>`;
        return `
          <div class="intel-box" data-type="${type}">
            ${description ? `
              <details ${openTypes.has(type) ? "open" : ""}>
                <summary class="intel-header">${header}</summary>
                <p class="intel-description">${description}</p>
              </details>` : `<div class="intel-header">${header}</div>` }
            <div class="intel-stats">
              ${StatDisplay.render(Icons.Speed, e.speed, t(I18nKeys.hud.stat.speed))}
              ${StatDisplay.render(Icons.Accuracy, e.accuracy, t(I18nKeys.hud.stat.accuracy))}
              ${StatDisplay.render(Icons.Damage, e.damage, t(I18nKeys.hud.stat.damage))}
              ${StatDisplay.render(Icons.Rate, fireRateVal, t(I18nKeys.hud.stat.rate))}
              ${StatDisplay.render(Icons.Range, e.attackRange, t(I18nKeys.hud.stat.range))}
            </div>
          </div>
        `;
      }).join("")}`;
    for (const box of intelDiv.querySelectorAll<HTMLElement>(".intel-box")) {
      const header = box.querySelector("summary");
      const description = box.querySelector(".intel-description")?.textContent;
      if (header && description) header.setAttribute("title", description);
    }
  }
}

export class SoldierListPanel {
  constructor(
    private callbacks: {
      onUnitClick: (unit: Unit, shiftHeld?: boolean) => void;
    }
  ) {}

  public update(state: GameState, selectedUnitId: string | null) {
    const listContainer = document.getElementById("soldier-list");
    if (!listContainer) return;

    const panel = document.getElementById("soldier-panel");
    if (panel) {
      if (state.status === "Deployment") {
        panel.style.display = "none";
      } else if (state.missionType !== MissionType.Prologue) {
        panel.style.display = "flex";
      }
    }

    const existingIds = new Set<string>(state.units.map(u => u.id));
    state.units.forEach((unit) => {
      let el = listContainer.querySelector(`.soldier-item[data-unit-id="${unit.id}"]`) as HTMLDivElement;
      if (!el) {
        el = document.createElement("div");
        el.dataset.unitId = unit.id;
        listContainer.appendChild(el);
      }
      SoldierWidget.update(el, unit, {
        context: "tactical",
        selected: unit.id === selectedUnitId,
        onClick: (e: Event) => this.callbacks.onUnitClick(unit, (e as MouseEvent).shiftKey),
      });
    });
    Array.from(listContainer.children).forEach((child) => {
      const id = (child as HTMLElement).dataset.unitId;
      if (id && !existingIds.has(id)) listContainer.removeChild(child);
    });
  }
}

export class GameOverPanel {
  constructor(
    private callbacks: {
      onAbortMission: () => void;
      objectivesPanel: ObjectivesPanel;
    }
  ) {}

  public update(container: HTMLElement, state: GameState) {
    if (container.querySelector(".game-over-summary")) return;
    
    container.innerHTML = "";
    const summaryDiv = document.createElement("div");
    summaryDiv.className = `game-over-summary${  state.status === "Won" ? "" : " lost"}`;
    const lossHeading = state.units.some((u) => u.state === UnitState.Extracted)
      ? I18nKeys.screen.debrief.header_partial
      : I18nKeys.screen.debrief.header_failed;
    summaryDiv.innerHTML = `
      <h2 class="game-over-title">${t(state.status === "Won" ? I18nKeys.screen.debrief.header_success : lossHeading)}</h2>
      <div class="game-over-objectives"><h3 class="game-over-panel-title">${t(I18nKeys.hud.objectives_title)}</h3>${this.callbacks.objectivesPanel.renderObjectivesList(state)}</div>
      <div class="game-over-stats">
        <p><strong>${t(I18nKeys.hud.operational_time)}</strong> ${(state.t / 1000).toFixed(1)}s</p>
        <p><strong>${t(I18nKeys.hud.hostiles_neutralized)}</strong> ${state.stats.aliensKilled}</p>
        <p><strong>${t(I18nKeys.hud.casualties)}</strong> ${state.stats.casualties}</p>
      </div>
      <button class="game-over-btn">${t(I18nKeys.hud.back_to_menu)}</button>
    `;
    summaryDiv.querySelector(".game-over-btn")?.addEventListener("click", () => this.callbacks.onAbortMission());
    container.appendChild(summaryDiv);
  }
}
