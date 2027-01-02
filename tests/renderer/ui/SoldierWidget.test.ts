// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { SoldierWidget } from "@src/renderer/ui/SoldierWidget";
import { getAvailableLocales, getCurrentLocale, setLocale, t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { createMockUnit } from "@tests/helpers/MockFactory";

// Mock dependencies
vi.mock("@src/renderer/ConfigManager", () => ({
  ConfigManager: {
    loadGlobal: vi.fn().mockReturnValue({
      unitStyle: "TacticalIcons",
      themeId: "default",
      locale: "en-corporate",
    }),
  },
}));

describe("SoldierWidget", () => {
  it("updates a waiting soldier's status when only the extraction warning changes", () => {
    const originalLocale = getCurrentLocale();
    const unit = createMockUnit();
    const card = SoldierWidget.render(unit, { context: "tactical" });
    const status = () => card.querySelector(".u-status-text")?.textContent;
    try {
      for (const locale of getAvailableLocales()) {
        setLocale(locale);
        SoldierWidget.update(card, { ...unit, extractionBlockedByThreat: true }, { context: "tactical" });
        expect(status()).toBe(t(I18nKeys.units.state.extraction_risk));
        expect(card.querySelector(".extraction-warning")).not.toBeNull();
        SoldierWidget.update(card, unit, { context: "tactical" });
        expect(status()).toBe(t(I18nKeys.units.state.idle));
        expect(card.querySelector(".extraction-warning")).toBeNull();
      }
    } finally {
      setLocale(originalLocale);
    }
  });

  const mockUnit: any = {
    id: "u1",
    name: "John Doe",
    archetypeId: "assault",
    hp: 100,
    maxHp: 100,
    state: "Idle",
    isDeployed: true,
    equipment: {},
    kills: 0,
    accuracy: 70,
    speed: 1.0,
    xp: 50,
    stats: {
      damage: 20,
      fireRate: 600,
      accuracy: 95,
      soldierAim: 90,
      attackRange: 10,
      speed: 20,
      equipmentAccuracyBonus: 0,
    },
  };

  const mockResult: any = {
    soldierId: "u1",
    name: "John Doe",
    xpBefore: 50,
    xpGained: 100,
    kills: 5,
    promoted: true,
    newLevel: 2,
    status: "Healthy",
  };

  it("should render tactical context correctly", () => {
    const options: any = { context: "tactical" };
    const el = SoldierWidget.render(mockUnit, options);

    expect(el.classList.contains("soldier-widget-tactical")).toBe(true);
    expect(el.textContent).toContain("John Doe");
    expect(el.textContent).toContain("100/100");
    // Check for icons or localized text in titles
    const speedDisplay = el.querySelector('.stat-display[title]');
    expect(speedDisplay?.getAttribute("title")).toBe(t(I18nKeys.hud.stat.speed));
  });

  it("should render debrief context correctly", () => {
    const options: any = { context: "debrief" };
    const el = SoldierWidget.render(mockResult, options);

    expect(el.classList.contains("soldier-widget-debrief")).toBe(true);
    expect(el.textContent).toContain("John Doe");
    expect(el.textContent).toContain(t(I18nKeys.units.lvl, { level: 1 }));
    expect(el.textContent).toContain("5"); // kills
    expect(el.textContent).toContain(t(I18nKeys.units.level_up));
  });

  it("should render roster context correctly", () => {
    const options: any = { context: "roster" };
    const el = SoldierWidget.render(mockUnit, options);

    expect(el.classList.contains("menu-item")).toBe(true);
    expect(el.textContent).toContain("John Doe");
    expect(el.textContent).toContain(t(I18nKeys.units.lvl, { level: 1 }));
    expect(el.textContent).toContain(t(I18nKeys.units.status.functional));
  });

  it("should render squad-builder context correctly", () => {
    const options: any = { context: "squad-builder" };
    const el = SoldierWidget.render(mockUnit, options);

    expect(el.classList.contains("soldier-card")).toBe(true);
    expect(el.textContent).toContain("John Doe");
    expect(el.textContent).toContain(t(I18nKeys.units.lvl, { level: 1 }));
    expect(el.textContent).toContain(t(I18nKeys.units.status.functional));
  });

  it("should handle double click if provided", () => {
    const onDoubleClick = vi.fn();
    const options: any = { context: "roster", onClick: vi.fn(), onDoubleClick };
    const el = SoldierWidget.render(mockUnit, options);

    // Double click only works if listeners are attached
    // We simulate it by dispatching the event
    el.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(onDoubleClick).toHaveBeenCalled();
  });

  it("should handle click and keyboard activation", () => {
    const onClick = vi.fn();
    const options: any = { context: "roster", onClick };
    const el = SoldierWidget.render(mockUnit, options);

    el.click();
    expect(onClick).toHaveBeenCalledTimes(1);

    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onClick).toHaveBeenCalledTimes(2);

    el.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
    expect(onClick).toHaveBeenCalledTimes(3);
  });

  it("should render recovery time in debrief if wounded", () => {
    const woundedResult = { ...mockResult, status: "Wounded", recoveryTime: 3 };
    const options: any = { context: "debrief" };
    const el = SoldierWidget.render(woundedResult, options);

    expect(el.textContent).toContain(t(I18nKeys.units.recovery_missions, { missions: 3, cost: 50 }));
    expect(el.classList.contains("wounded")).toBe(true);
  });

  it("should render level up in debrief if promoted", () => {
    const promotedResult = { ...mockResult, promoted: true, newLevel: 3 };
    const options: any = { context: "debrief" };
    const el = SoldierWidget.render(promotedResult, options);

    expect(el.textContent).toContain(t(I18nKeys.units.level_up));
    expect(el.textContent).toContain(t(I18nKeys.units.lvl, { level: 3 }));
  });

  it("should render stats in squad-builder context", () => {
    const options: any = { context: "squad-builder" };
    const el = SoldierWidget.render(mockUnit, options);

    // Labels are now in titles of StatDisplay
    expect(el.querySelector(`.stat-display[title="${t(I18nKeys.hud.stat.speed)}"]`)).not.toBeNull();
    expect(el.querySelector(`.stat-display[title="${t(I18nKeys.hud.stat.accuracy)}"]`)).not.toBeNull();
  });

  it("should skip DOM rebuilding if data and options are unchanged (voidlock-85sr2)", () => {
    const options: any = { context: "tactical" };
    const el = document.createElement("div");
    
    // First update - builds DOM
    SoldierWidget.update(el, mockUnit, options);
    
    // Mark one of the rendered child elements to verify if it stays
    const identitySpan = el.querySelector(".soldier-identity");
    expect(identitySpan).toBeTruthy();
    (identitySpan as any).__testMarker = "original";

    // Second update with identical data
    SoldierWidget.update(el, mockUnit, options);

    // Verify it was NOT rebuilt (marker is still there)
    const identitySpan2 = el.querySelector(".soldier-identity");
    expect(identitySpan2).toBe(identitySpan);
    expect((identitySpan2 as any).__testMarker).toBe("original");

    // Third update with modified data (e.g. HP changed)
    const modifiedUnit = { ...mockUnit, hp: 50 };
    SoldierWidget.update(el, modifiedUnit, options);

    // Verify it WAS rebuilt (marker is gone)
    const identitySpan3 = el.querySelector(".soldier-identity");
    expect(identitySpan3).toBeTruthy();
    expect((identitySpan3 as any).__testMarker).toBeUndefined();
  });
});
