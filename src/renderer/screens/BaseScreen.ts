import type { InputDispatcher } from "@src/renderer/InputDispatcher";
import type { ShortcutInfo } from "@src/renderer/types/input";
import { InputPriority } from "@src/renderer/types/input";
import { UIUtils } from "@src/renderer/utils/UIUtils";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

export abstract class BaseScreen {
  protected container: HTMLElement;

  constructor(
    containerId: string,
    protected inputDispatcher: InputDispatcher,
    protected screenId: string,
  ) {
    let el = document.getElementById(containerId);
    if (!el) {
      const isTest = typeof process !== "undefined" && process.env?.VITEST;
      if (isTest) {
        el = document.createElement("div");
        el.id = containerId;
        document.body.appendChild(el);
      } else {
        throw new Error(`Container #${containerId} not found`);
      }
    }
    this.container = el;
  }

  public show(..._args: unknown[]): void {
    this.container.style.display = "flex";
    this.container.scrollTop = 0;
    this.pushInputContext();
    this.focusFirstButton();
  }

  public hide(): void {
    this.container.style.display = "none";
    this.inputDispatcher.popContext(this.screenId);
  }

  protected focusFirstButton(): void {
    const firstBtn = this.container.querySelector("button");
    if (firstBtn instanceof HTMLElement) {
      try {
        firstBtn.focus({ preventScroll: true });
      } catch {
        firstBtn.focus();
      }
    }
  }

  protected pushInputContext(): void {
    this.inputDispatcher.pushContext({
      id: this.screenId,
      priority: this.getInputPriority(),
      trapsFocus: this.getTrapsFocus(),
      container: this.container,
      handleKeyDown: (e) => this.handleKeyDown(e),
      getShortcuts: () => this.getShortcuts(),
    });
  }

  protected getInputPriority(): InputPriority {
    return InputPriority.UI;
  }

  protected getTrapsFocus(): boolean {
    return true;
  }

  protected getShortcuts(): ShortcutInfo[] {
    return [
      {
        key: "Arrows",
        label: t(I18nKeys.common.shortcuts.navigate),
        description: t(I18nKeys.common.shortcuts.move_selection),
        category: "Navigation",
      },
      {
        key: "Enter",
        label: t(I18nKeys.common.shortcuts.select),
        description: t(I18nKeys.common.shortcuts.activate_button),
        category: "Navigation",
      },
    ];
  }

  protected getNavigationOrientation(): "vertical" | "horizontal" | "both" {
    return "vertical";
  }

  protected handleKeyDown(e: KeyboardEvent): boolean {
    if (
      e.key === "ArrowDown" ||
      e.key === "ArrowUp" ||
      e.key === "ArrowLeft" ||
      e.key === "ArrowRight"
    ) {
      return UIUtils.handleArrowNavigation(e, this.container, {
        orientation: this.getNavigationOrientation(),
      });
    }
    return false;
  }
}
