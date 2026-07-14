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
    input.style.width = "100%";
    input.style.marginTop = "10px";
    input.style.padding = "8px";
    input.style.background = "var(--color-modal-input-bg)";
    input.style.border = "1px solid var(--color-border)";
    input.style.color = "var(--color-text)";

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
    backdrop.style.position = "fixed";
    backdrop.style.inset = "0";
    backdrop.style.backgroundColor = "var(--color-modal-backdrop)";
    backdrop.style.zIndex = (options.zIndex || 2000).toString();
    backdrop.style.backdropFilter = "blur(var(--color-modal-backdrop-blur))";
    backdrop.style.display = "flex";
    backdrop.style.alignItems = "center";
    backdrop.style.justifyContent = "center";

    const modal = document.createElement("div");
    modal.className = "modal-window flex-col gap-20 p-40";
    modal.style.backgroundColor = "var(--color-surface-elevated)";
    modal.style.border = "2px solid var(--color-primary)";
    modal.style.minWidth = "300px";
    modal.style.maxWidth = "80vw";
    modal.style.boxShadow = "0 0 30px var(--color-primary-glow)";
    modal.style.animation = "modal-fade-in 0.2s ease-out";

    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");

    if (options.title) {
      const titleElement = document.createElement("h2");
      titleElement.id = "modal-title";
      titleElement.textContent = options.title;
      titleElement.style.margin = "0";
      titleElement.style.color = "var(--color-primary)";
      titleElement.style.letterSpacing = "2px";
      titleElement.style.borderBottom = "1px solid var(--color-border)";
      titleElement.style.paddingBottom = "10px";
      modal.appendChild(titleElement);
      modal.setAttribute("aria-labelledby", "modal-title");
    }

    if (options.message) {
      const messageElement = document.createElement("p");
      messageElement.id = "modal-message";
      messageElement.textContent = options.message;
      messageElement.style.lineHeight = "1.6";
      messageElement.style.fontSize = "1.1em";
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
      buttonsContainer.className = "flex-row gap-10 justify-center";
      buttonsContainer.style.marginTop = "10px";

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
    } else {
      const primaryBtn = modal.querySelector(".primary-button") as HTMLElement;
      if (primaryBtn) {
        primaryBtn.focus();
      } else {
        const firstBtn = modal.querySelector("button") as HTMLElement;
        if (firstBtn) firstBtn.focus();
      }
    }
  }

  private handleKeyDown(e: KeyboardEvent): boolean {
    if (!this.activeModal) return false;

    const { options, instance } = this.activeModal;

    if (e.key === "Escape") {
      const cancelBtn = options.buttons?.find((b) => b.isCancel);
      if (cancelBtn) {
        cancelBtn.onClick(instance);
      } else {
        instance.close();
      }
      return true;
    } if (e.key === "Enter") {
      const primaryBtn = options.buttons?.find((b) => b.isPrimary);
      if (primaryBtn) {
        primaryBtn.onClick(instance);
        return true;
      }
    }
    return false;
  }
}
