// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { MenuRenderer } from "@src/renderer/ui/MenuRenderer";

/**
 * On a phone "0. Back" was pinned over the list and lay on a choice. The
 * choices are a block that scrolls above it (voidlock-t7z5q).
 */
describe("the command menu", () => {
  it("keeps Back out of the block of choices", () => {
    document.body.innerHTML = MenuRenderer.renderMenu({
      title: "Orders",
      breadcrumbs: [],
      options: [
        { key: "1", label: "1. Move", isBack: false, disabled: false },
        { key: "2", label: "2. Hold", isBack: false, disabled: true },
        { key: "0", label: "0. Back", isBack: true, disabled: false },
      ],
    } as any);

    const choices = document.querySelector(".menu-choices")!;
    expect(
      [...choices.querySelectorAll(".command-item")].map((e) => e.textContent),
    ).toEqual(["1. Move", "2. Hold"]);
    expect(document.querySelector(".menu-item-back")!.parentElement).toBe(
      document.body,
    );
  });
});
