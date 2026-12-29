import type { RenderableMenuState } from "@src/renderer/MenuController";

export class MenuRenderer {
  public static escapeHtml(unsafe: string): string {
    return unsafe
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  public static renderMenu(state: RenderableMenuState): string {
    let html = "";

    if (state.breadcrumbs && state.breadcrumbs.length > 0) {
      const breadcrumbsHtml = state.breadcrumbs
        .map((b) => this.escapeHtml(b))
        .join(" &gt; ");
      html += `<div class="menu-breadcrumbs">${breadcrumbsHtml}</div>`;
    }

    html += `<h3 class="menu-title">${this.escapeHtml(state.title)}</h3>`;

    if (state.error) {
      html += `<p class="menu-error">${this.escapeHtml(state.error)}</p>`;
    }

    // The choices are a block of their own, so that a phone can scroll them
    // above Back without Back lying on any (voidlock-t7z5q).
    let choices = "";
    let back = "";

    state.options.forEach((opt) => {
      let cssClass = "menu-item command-item";
      if (opt.disabled) {
        cssClass += " disabled";
      } else {
        cssClass += " clickable";
        if (opt.isBack) {
          cssClass += " menu-item-back";
        }
      }

      // A disabled entry with a reason can still be focused, to read it.
      const tabIndex = opt.disabled && !opt.reason ? -1 : 0;
      let dataAttrs = ` role="menuitem" tabindex="${tabIndex}"`;
      if (opt.disabled) {
        dataAttrs += ` aria-disabled="true"`;
        if (opt.reason) dataAttrs += ` data-reason="${this.escapeHtml(opt.reason)}"`;
      }
      if (opt.dataAttributes) {
        Object.entries(opt.dataAttributes).forEach(([k, v]) => {
          dataAttrs += ` data-${k}="${this.escapeHtml(v)}"`;
        });
      }

      const item = `<div class="${cssClass}" ${dataAttrs}>${this.escapeHtml(opt.label)}</div>`;
      if (opt.isBack) back += item;
      else choices += item;
    });

    html += `<div class="menu-choices">${choices}</div>${back}`;

    if (state.footer) {
      const footer = this.escapeHtml(state.footer);
      html += `<p class="menu-footer-text" data-footer="${footer}">${footer}</p>`;
    }

    return html;
  }
}
