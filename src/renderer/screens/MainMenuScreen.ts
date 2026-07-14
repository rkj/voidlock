import type { InputDispatcher } from "@src/renderer/InputDispatcher";
import { BaseScreen } from "./BaseScreen";

export class MainMenuScreen extends BaseScreen {
  private hasPlayedTitleSplash = false;
  private splashTimer: number | null = null;

  constructor(
    containerId: string,
    inputDispatcher: InputDispatcher,
  ) {
    super(containerId, inputDispatcher, "main-menu");
  }

  public override show() {
    super.show();
    const hasSplash = this.container.querySelector(".title-splash");
    if (hasSplash) {
      const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // Disable splash in E2E or if reduced motion is preferred
      const isE2E = (window as unknown as Record<string, boolean>).isE2E || navigator.userAgent.includes("Puppeteer") || navigator.userAgent.includes("HeadlessChrome");
      
      if (!this.hasPlayedTitleSplash && !prefersReducedMotion && !isE2E) {
        this.hasPlayedTitleSplash = true;
        this.container.classList.remove("title-splash-complete");
        this.container.classList.add("title-splash-active");
        this.splashTimer = window.setTimeout(() => {
          this.container.classList.remove("title-splash-active");
          this.container.classList.add("title-splash-complete");
          this.splashTimer = null;
          // Re-focus after splash completes to ensure keyboard navigation is ready
          this.focusFirstButton();
        }, 1900);
      } else {
        this.hasPlayedTitleSplash = true;
        this.container.classList.remove("title-splash-active");
        this.container.classList.add("title-splash-complete");
      }
    }
  }

  public override hide() {
    super.hide();
    if (this.splashTimer !== null) {
      window.clearTimeout(this.splashTimer);
      this.splashTimer = null;
      this.container.classList.remove("title-splash-active");
      this.container.classList.add("title-splash-complete");
    }
  }
}
