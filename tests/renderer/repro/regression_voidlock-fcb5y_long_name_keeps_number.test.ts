// @vitest-environment jsdom
/**
 * A long name pushed the unit number, the key that selects the soldier, off the
 * mission's soldier card (voidlock-fcb5y). The name gives way instead: it sits
 * in its own element, which the style sheet lets shrink.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "@src/renderer/jsx";
import { TacticalSoldier } from "@src/renderer/ui/SoldierWidget";
import type { Unit } from "@src/shared/types";
import { UnitState } from "@src/shared/types";

const unit = {
  id: "s",
  state: UnitState.Idle,
  hp: 100,
  maxHp: 100,
  stats: { speed: 20 },
} as Partial<Unit> as Unit;

describe("voidlock-fcb5y: the mission soldier card", () => {
  it("keeps the unit number apart from the name", () => {
    const card = document.createElement("div");
    card.appendChild(
      createElement(TacticalSoldier, { unit, displayName: "Colette Dietrich (3)" }),
    );

    expect(card.querySelector(".u-id")?.textContent).toBe("Colette Dietrich (3)");
    expect(card.querySelector(".u-name")?.textContent).toBe("Colette Dietrich");
    expect(card.querySelector(".u-number")?.textContent).toBe(" (3)");
  });

  it("lets only the name shrink", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/styles/soldier-widget.css"),
      "utf8",
    );
    const rule = (selector: string) =>
      css.match(new RegExp(`\\n${selector.replaceAll(".", "\\.")} \\{([^}]*)\\}`))?.[1] ?? "";

    // Narrow cards stack the header, where only a cap lets the name shrink.
    expect(rule(".soldier-identity")).toContain("max-width: 100%");
    expect(rule(".soldier-identity .u-name")).toContain("text-overflow: ellipsis");
    expect(rule(".soldier-identity .u-number")).toContain("flex-shrink: 0");
    expect(rule(".soldier-info-header .u-hp")).toContain("flex-shrink: 0");
  });
});
