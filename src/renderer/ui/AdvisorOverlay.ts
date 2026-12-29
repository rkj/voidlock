import type { AdvisorMessage } from "@src/renderer/controllers/TutorialManager";
import type { GameClient } from "@src/client/GameClient";
import type { ThemeManager } from "@src/renderer/ThemeManager";
import { Logger } from "@src/shared/Logger";
import type { InputDispatcher } from "@src/renderer/InputDispatcher";
import { InputPriority } from "@src/renderer/types/input";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import advisorStylesUrl from "@src/styles/advisor.css?url";

interface QueuedMessage {
  msg: AdvisorMessage;
  onDismiss?: () => void;
}

export class AdvisorOverlay {
  private container: HTMLElement;
  private contactContainer: HTMLElement;
  private messageQueue: QueuedMessage[] = [];
  private isShowingBlockingMessage = false;

  constructor(
    private gameClient: GameClient,
    private themeManager: ThemeManager,
    private inputDispatcher: InputDispatcher,
  ) {
    this.container = this.createContainer();
    this.contactContainer = document.createElement("div");
    this.contactContainer.className = "advisor-overlay-container advisor-contact-container";
    document.body.appendChild(this.contactContainer);
    this.injectStyles();
  }

  private createContainer(): HTMLElement {
    let container = document.getElementById("advisor-overlay-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "advisor-overlay-container";
      container.className = "advisor-overlay-container";
      document.body.appendChild(container);
    }
    return container;
  }

  public destroy() {
    this.messageQueue = [];
    this.isShowingBlockingMessage = false;
    this.container.remove();
    this.contactContainer.remove();
  }

  private injectStyles() {
    if (!document.getElementById("advisor-styles")) {
      const link = document.createElement("link");
      link.id = "advisor-styles";
      link.rel = "stylesheet";
      link.href = advisorStylesUrl;
      document.head.appendChild(link);
    }
  }

  public showMessage(msg: AdvisorMessage, onDismiss?: () => void) {
    if (msg.blocking) {
      if (this.isShowingBlockingMessage) {
        Logger.info(`Advisor queueing blocking message: ${msg.id}`);
        this.messageQueue.push({ msg, onDismiss });
        return;
      }
      this.isShowingBlockingMessage = true;
    }

    this.renderMessage(msg, () => {
      if (onDismiss) onDismiss();
      if (msg.blocking) {
        this.isShowingBlockingMessage = false;
        this.processQueue();
      }
    });
  }

  private processQueue() {
    if (this.messageQueue.length > 0 && !this.isShowingBlockingMessage) {
      const next = this.messageQueue.shift();
      if (next) this.showMessage(next.msg, next.onDismiss);
    }
  }

  private buildMessageElement(msg: AdvisorMessage): HTMLElement {
    const messageEl = document.createElement(msg.contactNotice ? "button" : "div");
    messageEl.className = "advisor-message";
    messageEl.dataset.msgId = msg.id;
    if (msg.duration) messageEl.classList.add("advisor-toast");
    if (msg.title || msg.illustration) messageEl.classList.add("advisor-narrative-modal");

    if (messageEl instanceof HTMLButtonElement) {
      messageEl.type = "button";
      messageEl.textContent = msg.text;
      return messageEl;
    }

    const portrait = msg.portrait || "logo_gemini";
    let portraitUrl = this.themeManager.getAssetUrl(portrait);
    if (!portraitUrl && portrait.includes(".")) portraitUrl = `assets/${portrait}`;
    if (!portraitUrl) portraitUrl = `assets/logo_gemini.webp`;

    let illustrationUrl = msg.illustration ? this.themeManager.getAssetUrl(msg.illustration) : null;
    if (!illustrationUrl && msg.illustration?.includes(".")) illustrationUrl = `assets/${msg.illustration}`;

    const hasDismissBtn = msg.blocking || (!msg.duration);
    const btnLabel = msg.blocking ? t(I18nKeys.common.continue) : t(I18nKeys.common.dismiss);
    // A blocking message with its own actions offers those instead of Continue.
    const buttons = msg.blocking && msg.actions?.length
      ? msg.actions.map((action) => `<button class="advisor-btn">${action.label}</button>`).join("")
      : hasDismissBtn ? `<button class="advisor-btn" data-id="dismiss">${btnLabel}</button>` : "";

    if (msg.blocking) {
      messageEl.setAttribute("role", "dialog");
      messageEl.setAttribute("aria-modal", "true");
      if (msg.title) {
        messageEl.setAttribute("aria-labelledby", `advisor-title-${msg.id}`);
      }
      messageEl.setAttribute("aria-describedby", `advisor-text-${msg.id}`);
    }

    messageEl.innerHTML = `
      ${msg.illustration ? `<div class="advisor-illustration"><img src="${illustrationUrl}" alt="${t(I18nKeys.common.illustration)}"></div>` : ""}
      <div class="advisor-header">
        <div class="advisor-portrait"><img src="${portraitUrl}" alt="${t(I18nKeys.common.advisor)}"></div>
        ${msg.title ? `<div class="advisor-title" id="advisor-title-${msg.id}">${msg.title}</div>` : ""}
      </div>
      <div class="advisor-content">
        <div class="advisor-text" id="advisor-text-${msg.id}">${msg.text}</div>
        ${buttons ? `<div class="advisor-controls">${buttons}</div>` : ""}
      </div>
    `;
    return messageEl;
  }

  private renderBlockingMessage(msg: AdvisorMessage, messageEl: HTMLElement, onDismiss?: () => void) {
    const releaseHold = this.gameClient.holdForDialog();
    const backdrop = document.createElement("div");
    backdrop.className = "advisor-modal-backdrop";
    backdrop.setAttribute("data-msg-id", msg.id);
    backdrop.appendChild(messageEl);
    document.body.appendChild(backdrop);

    const dismiss = () => {
      this.inputDispatcher.popContext(`advisor-${msg.id}`);
      backdrop.remove();
      releaseHold();
      Logger.info(`Advisor message dismissed: ${msg.id}`);
      if (onDismiss) onDismiss();
    };

    // Index of the button chosen; a message without actions only closes.
    const choose = (index: number) => {
      dismiss();
      msg.actions?.[index]?.onClick();
    };

    messageEl.querySelectorAll(".advisor-btn").forEach((button, index) => {
      button.addEventListener("click", () => choose(index));
    });

    this.inputDispatcher.pushContext({
      id: `advisor-${msg.id}`,
      priority: InputPriority.Overlay,
      trapsFocus: true,
      modal: true,
      container: messageEl,
      handleKeyDown: (e) => {
        if (e.key === "Enter" || e.key === " ") { choose(0); return true; }
        return false;
      },
      getShortcuts: () => [{
        key: "Enter",
        label: t(I18nKeys.common.continue),
        description: t(I18nKeys.common.shortcuts.close_modal),
        category: "Navigation"
      }],
    });
  }

  private renderToastMessage(msg: AdvisorMessage, messageEl: HTMLElement, onDismiss?: () => void) {
    const hasDismissBtn = !msg.duration;
    if (msg.contactNotice) {
      this.contactContainer.appendChild(messageEl);
      messageEl.addEventListener("click", () => {
        messageEl.remove();
        onDismiss?.();
      });
    } else {
      this.container.appendChild(messageEl);
    }

    if (hasDismissBtn) {
      messageEl.querySelector(".advisor-btn")?.addEventListener("click", () => {
        messageEl.remove();
        Logger.info(`Advisor toast dismissed: ${msg.id}`);
        if (onDismiss) onDismiss();
      });
    }

    if (msg.duration && msg.contactNotice) {
      setTimeout(() => messageEl.remove(), msg.duration);
    } else if (msg.duration) {
      setTimeout(() => {
        messageEl.classList.add("hiding");
        setTimeout(() => messageEl.remove(), 500);
      }, msg.duration);
    }
  }

  private renderMessage(msg: AdvisorMessage, onDismiss?: () => void) {
    Logger.info(`Advisor showing message: ${msg.id}`);
    const messageEl = this.buildMessageElement(msg);

    if (msg.blocking) {
      this.renderBlockingMessage(msg, messageEl, onDismiss);
    } else {
      this.renderToastMessage(msg, messageEl, onDismiss);
    }
  }
}
