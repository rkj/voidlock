import { DIRECTOR_EXPANSION_ROSTER, DIRECTOR_STANDARD_ROSTER } from "@src/content/libraries";
import { EnemyType } from "@src/shared/types";
import { enemyDescription, enemyName } from "@src/renderer/i18n/enemyName";
import type { InputContext, ShortcutInfo } from "@src/renderer/types/input";
import { InputPriority } from "@src/renderer/types/input";
import type { InputDispatcher } from "@src/renderer/InputDispatcher";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

export class KeyboardHelpOverlay implements InputContext {
  public id = "KeyboardHelpOverlay";
  public priority = InputPriority.Overlay;
  public trapsFocus = true;
  public modal = true;
  public container: HTMLElement;

  private backdrop: HTMLElement;

  constructor(private inputDispatcher: InputDispatcher) {
    this.backdrop = document.createElement("div");
    this.backdrop.id = "keyboard-help-overlay";
    this.backdrop.className = "help-overlay-backdrop";

    this.container = document.createElement("div");
    this.container.className = "help-overlay-window flex-col gap-20 p-40";

    this.container.setAttribute("role", "dialog");
    this.container.setAttribute("aria-modal", "true");

    this.backdrop.appendChild(this.container);
    this.backdrop.addEventListener("click", (event) => {
      if (event.target === this.backdrop) this.hide();
    });
    document.body.appendChild(this.backdrop);
  }

  public show() {
    this.render();
    this.backdrop.style.display = "flex";
    this.inputDispatcher.pushContext(this);
    // Enter and Space must not reach the control focused underneath.
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  public dismiss(): boolean {
    this.hide();
    return true;
  }

  public hide() {
    this.backdrop.style.display = "none";
    this.inputDispatcher.popContext(this.id);
  }

  public destroy() {
    this.hide();
    this.backdrop.remove();
  }

  private render() {
    this.container.innerHTML = "";

    const title = document.createElement("h2");
    title.id = "keyboard-help-title";
    title.className = "help-overlay-title";
    title.textContent = t(I18nKeys.common.shortcuts.title);
    this.container.appendChild(title);
    this.container.setAttribute("aria-labelledby", "keyboard-help-title");

    const guide = document.createElement("details");
    guide.className = "help-enemy-guide";
    const heading = document.createElement("summary");
    heading.textContent = t(I18nKeys.enemy.guide);
    guide.appendChild(heading);
    const entries = document.createElement("dl");
    const types = [
      ...DIRECTOR_STANDARD_ROSTER,
      ...DIRECTOR_EXPANSION_ROSTER,
      // The mission manager places these in the prologue and hive objectives.
      EnemyType.Tutorial,
      EnemyType.Hive,
    ]
      .sort((a, b) => enemyName(a).localeCompare(enemyName(b)));
    for (const type of types) {
      const name = document.createElement("dt");
      name.textContent = enemyName(type);
      const description = document.createElement("dd");
      description.textContent = enemyDescription(type) ?? "";
      entries.append(name, description);
    }
    guide.appendChild(entries);
    this.container.appendChild(guide);

    const shortcuts = this.inputDispatcher.getActiveShortcuts();

    // Group by category
    const grouped = new Map<string, ShortcutInfo[]>();
    shortcuts.forEach((s) => {
      const list = grouped.get(s.category) ?? [];
      list.push(s);
      grouped.set(s.category, list);
    });

    const categories: ShortcutInfo["category"][] = [
      "General",
      "Tactical",
      "Navigation",
      "Menu",
    ];

    categories.forEach((category) => {
      const list = grouped.get(category);
      if (list && list.length > 0) {
        const section = document.createElement("div");
        section.className = "help-section flex-col gap-10";

        const header = document.createElement("h3");
        header.className = "help-section-header";
        const categoryKey = I18nKeys.common.shortcuts.category[category.toLowerCase() as keyof typeof I18nKeys.common.shortcuts.category];
        header.textContent = categoryKey ? t(categoryKey) : category;
        section.appendChild(header);

        list.forEach((s) => {
          const row = document.createElement("div");
          row.className = "help-row flex-row justify-between items-center";

          const keyLabel = document.createElement("span");
          keyLabel.className = "shortcut-key";
          keyLabel.textContent = s.label;

          const desc = document.createElement("span");
          desc.className = "shortcut-desc";
          desc.textContent = s.description;

          row.appendChild(keyLabel);
          row.appendChild(desc);
          section.appendChild(row);
        });

        this.container.appendChild(section);
      }
    });

    const footer = document.createElement("div");
    footer.className = "help-overlay-footer";
    footer.textContent = t(I18nKeys.common.shortcuts.press_to_close);
    this.container.appendChild(footer);
  }

  public handleKeyDown(e: KeyboardEvent): boolean {
    if (e.key === "Escape" || e.key === "?") {
      this.hide();
      return true;
    }
    return false;
  }

  public getShortcuts(): ShortcutInfo[] {
    return [
      {
        key: "ESC",
        label: "Esc",
        description: t(I18nKeys.common.shortcuts.close_help),
        category: "Navigation",
      },
      {
        key: "?",
        label: "?",
        description: t(I18nKeys.common.shortcuts.close_help),
        category: "Navigation",
      },
    ];
  }
}
