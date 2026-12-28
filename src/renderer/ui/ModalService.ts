import { InputPriority } from "@src/renderer/types/input";
import { InputDispatcher } from "@src/renderer/InputDispatcher";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

export interface ModalOptions {
  title?: string;
  message?: string;
  content?: HTMLElement | ((instance: ModalInstance) => HTMLElement);
  buttons?: ModalButton[];
  onClose?: () => void;
  zIndex?: number;
  /**
   * The primary button destroys something: the dialog opens on Cancel, and
   * Enter and Space press only the button that has focus (voidlock-9sesy).
   */
  destructive?: boolean;
}

export interface ModalButton {
  label: string;
  className?: string;
  onClick: (modal: ModalInstance) => void;
  isPrimary?: boolean;
  isCancel?: boolean;
}

export interface ModalInstance {
  close: (value?: unknown) => void;
}

export class ModalService {
  private container: HTMLElement;
  private queue: Array<{
    options: ModalOptions;
    resolve: (value: unknown) => void;
  }> = [];
  private activeModal: {
    options: ModalOptions;
    element: HTMLElement;
    backdrop: HTMLElement;
    resolve: (value: unknown) => void;
    instance: ModalInstance;
  } | null = null;

  constructor(private inputDispatcher: InputDispatcher) {
    let container = document.getElementById("modal-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "modal-container";
      document.body.appendChild(container);
    }
    this.container = container;
  }

  public async alert(message: string, title: string = t(I18nKeys.common.alert)): Promise<void> {
    return this.show({
      title,
      message,
      buttons: [
        {
          label: t(I18nKeys.common.ok),
          isPrimary: true,
          onClick: (modal) => modal.close(),
        },
      ],
    });
  }

  public async confirm(
    message: string,
    title: string = t(I18nKeys.common.confirm),
  ): Promise<boolean> {
    return this.show({
      title,
      message,
      destructive: true,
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
    });
  }

  public async prompt(
    message: string,
    defaultValue: string = "",
    title: string = t(I18nKeys.common.input),
  ): Promise<string | null> {
    const input = document.createElement("input");
    input.type = "text";
    input.value = defaultValue;
    input.className = "modal-prompt-input";

    return this.show({
      title,
      message,
      content: input,
      buttons: [
        {
          label: t(I18nKeys.common.cancel),
          isCancel: true,
          onClick: (modal) => modal.close(null),
        },
        {
          label: t(I18nKeys.common.ok),
          isPrimary: true,
          onClick: (modal) => modal.close(input.value),
        },
      ],
    });
  }

  public show<T>(options: ModalOptions): Promise<T> {
    return new Promise((resolve) => {
      this.queue.push({
        options,
        resolve: resolve as (value: unknown) => void,
      });
      this.processQueue();
    });
  }

  private processQueue() {
    if (this.activeModal || this.queue.length === 0) return;

    const item = this.queue.shift();
    if (!item) return;
    const { options, resolve } = item;
    this.renderModal(options, resolve);
  }

  private renderModal(
    options: ModalOptions,
    resolve: (value: unknown) => void,
  ) {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.style.zIndex = (options.zIndex || 2000).toString();

    const modal = document.createElement("div");
    modal.className = "modal-window flex-col gap-20 p-40";

    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");

    if (options.title) {
      const titleElement = document.createElement("h2");
      titleElement.id = "modal-title";
      titleElement.className = "modal-title";
      titleElement.textContent = options.title;
      modal.appendChild(titleElement);
      modal.setAttribute("aria-labelledby", "modal-title");
    }

    if (options.message) {
      const messageElement = document.createElement("p");
      messageElement.id = "modal-message";
      messageElement.className = "modal-message";
      messageElement.textContent = options.message;
      modal.appendChild(messageElement);
      modal.setAttribute("aria-describedby", "modal-message");
    }

    const instance: ModalInstance = {
      close: (value?: unknown) => {
        if (this.activeModal?.element === modal) {
          this.inputDispatcher.popContext("ModalService");
          this.container.removeChild(backdrop);
          const currentResolve = this.activeModal.resolve;
          this.activeModal = null;
          if (options.onClose) options.onClose();
          currentResolve(value);
          this.processQueue();
        }
      },
    };

    if (options.content) {
      if (typeof options.content === "function") {
        modal.appendChild(options.content(instance));
      } else {
        modal.appendChild(options.content);
      }
    }

    if (options.buttons && options.buttons.length > 0) {
      const buttonsContainer = document.createElement("div");
      buttonsContainer.className = "modal-buttons flex-row gap-10 justify-center";

      options.buttons.forEach((btnOptions) => {
        const btn = document.createElement("button");
        btn.textContent = btnOptions.label;
        if (btnOptions.className) {
          btn.className = btnOptions.className;
        } else if (btnOptions.isPrimary) {
          btn.className = "primary-button";
        }

        btn.addEventListener("click", () => btnOptions.onClick(instance));
        buttonsContainer.appendChild(btn);
      });
      modal.appendChild(buttonsContainer);
    }

    backdrop.appendChild(modal);
    this.container.appendChild(backdrop);
    this.activeModal = { options, element: modal, backdrop, resolve, instance };

    this.inputDispatcher.pushContext({
      id: "ModalService",
      priority: InputPriority.System,
      trapsFocus: true,
      modal: true,
      dismiss: () => this.dismiss(),
      container: modal,
      handleKeyDown: (e) => this.handleKeyDown(e),
      getShortcuts: () => [
        {
          key: "Enter",
          label: t(I18nKeys.common.shortcuts.confirm),
          description: t(I18nKeys.common.shortcuts.primary_action),
          category: "Navigation",
        },
        {
          key: "ESC",
          label: t(I18nKeys.common.shortcuts.cancel),
          description: t(I18nKeys.common.shortcuts.close_modal),
          category: "Navigation",
        },
      ],
    });

    // Focus management
    const input = modal.querySelector("input") as HTMLElement;
    if (input) {
      input.focus();
    } else if (options.destructive) {
      const cancel = options.buttons?.findIndex((b) => b.isCancel) ?? -1;
      modal.querySelectorAll<HTMLButtonElement>(".modal-buttons button")[cancel]?.focus();
    } else {
      const primaryBtn = modal.querySelector(".primary-button") as HTMLElement;
      if (primaryBtn) {
        primaryBtn.focus();
      } else {
        const firstBtn = modal.querySelector("button:not(:disabled)") as HTMLElement;
        if (firstBtn) firstBtn.focus();
      }
    }
  }

  /** The same as Escape: cancel if the dialog has a cancel button, else close. */
  private dismiss(): boolean {
    if (!this.activeModal) return false;
    const { options, instance } = this.activeModal;
    const cancelBtn = options.buttons?.find((b) => b.isCancel);
    if (cancelBtn) {
      cancelBtn.onClick(instance);
    } else {
      instance.close();
    }
    return true;
  }

  private handleKeyDown(e: KeyboardEvent): boolean {
    if (!this.activeModal) return false;

    const { options, instance } = this.activeModal;

    if (e.key === "Escape") {
      return this.dismiss();
    } if (e.key === "Enter") {
      // Enter on a focused non-primary button activates that button.
      const focused = document.activeElement;
      const onButton =
        focused instanceof HTMLButtonElement && this.activeModal.element.contains(focused);
      if (onButton && (options.destructive || !focused.classList.contains("primary-button"))) {
        focused.click();
        return true;
      }
      if (options.destructive) return true;
      const primaryBtn = options.buttons?.find((b) => b.isPrimary);
      if (primaryBtn) {
        primaryBtn.onClick(instance);
        return true;
      }
    }
    return false;
  }
}
