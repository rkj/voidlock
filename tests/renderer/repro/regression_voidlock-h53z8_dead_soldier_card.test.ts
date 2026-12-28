// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { SoldierWidget } from "@src/renderer/ui/SoldierWidget";
import { setLocale } from "@src/renderer/i18n";
import { UnitState } from "@src/shared/types";

describe("dead soldier card (voidlock-h53z8)", () => {
  it("shows no negative hit points and no order", () => {
    setLocale("en-standard");
    const card = document.createElement("div");
    SoldierWidget.update(
      card,
      {
        id: "u1",
        name: "Ferro (1)",
        hp: -5,
        maxHp: 100,
        state: UnitState.Dead,
        activeCommand: { type: "EXPLORE", label: "Exploring" },
        commandQueue: [],
        stats: { speed: 20, equipmentAccuracyBonus: 0, soldierAim: 90 },
      } as any,
      { context: "tactical" },
    );

    expect(card.querySelector(".u-hp")?.textContent).toBe("0/100");
    expect(card.querySelector(".u-status-text")?.textContent).toBe("Dead");
    expect(card.classList.contains("dead")).toBe(true);
  });
});
