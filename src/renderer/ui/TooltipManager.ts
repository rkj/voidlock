import { isTouchScreen } from "@src/renderer/utils/isTouchScreen";

export class TooltipManager {
  private activeTooltip: HTMLElement | null = null;
  private activeTarget: HTMLElement | null = null;

  constructor() {
    document.addEventListener("click", this.handleClick, true);
    document.addEventListener("touchmove", this.dismiss, { passive: true });
    document.addEventListener("scroll", this.dismiss, { capture: true, passive: true });
  }

  public destroy() {
    document.removeEventListener("click", this.handleClick, true);
    document.removeEventListener("touchmove", this.dismiss);
    document.removeEventListener("scroll", this.dismiss, true);
    this.dismiss();
  }

  // A touch scroll does not produce a click. Inspect only completed taps and
  // leave scrolling to the browser, including when a swipe is already underway.
  private handleClick = (event: MouseEvent) => {
    if (!isTouchScreen() || !(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLElement>("[data-tooltip]");
    if (target) {
      if (target === this.activeTarget) this.dismiss();
      else this.show(target);
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
    } else if (!this.activeTooltip?.contains(event.target)) {
      this.dismiss();
    }
  };

  private show(target: HTMLElement) {
    this.dismiss();

    const text = target.getAttribute("data-tooltip");
    if (!text) return;

    const popover = document.createElement("div");
    popover.className = "inspect-popover";
    popover.textContent = text;

    document.body.appendChild(popover);

    const rect = target.getBoundingClientRect();
    const popoverRect = popover.getBoundingClientRect();

    let top = rect.top - popoverRect.height - 10;
    let left = rect.left + rect.width / 2 - popoverRect.width / 2;

    // Boundary checks
    if (top < 10) top = rect.bottom + 10;
    if (left < 10) left = 10;
    if (left + popoverRect.width > window.innerWidth - 10) {
      left = window.innerWidth - popoverRect.width - 10;
    }

    popover.style.top = `${top}px`;
    popover.style.left = `${left}px`;

    this.activeTooltip = popover;
    this.activeTarget = target;
    target.classList.add("inspecting");
  }

  private dismiss = () => {
    if (this.activeTooltip) {
      this.activeTooltip.remove();
      this.activeTooltip = null;
    }
    if (this.activeTarget) {
      this.activeTarget.classList.remove("inspecting");
      this.activeTarget = null;
    }
  };
}
