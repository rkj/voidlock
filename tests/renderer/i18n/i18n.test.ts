/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach } from "vitest";
import { t, setLocale, getCurrentLocale, getAvailableLocales, applyLocale } from "@src/renderer/i18n/index";
import { I18nKeys } from "@src/renderer/i18n/keys";
import { pl } from "@src/renderer/i18n/locales/pl";

describe("i18n system", () => {
  beforeEach(() => {
    setLocale("en-corporate");
  });

  it("should return the correct translation for a given key", () => {
    expect(t(I18nKeys.menu.campaign)).toBe("Active Contracts");
    expect(t(I18nKeys.common.back)).toBe("Back");
  });

  it("should return the key itself if no translation is found", () => {
    expect(t("non.existent.key" as any)).toBe("non.existent.key");
  });

  it("should allow changing the locale", () => {
    setLocale("en-corporate");
    expect(getCurrentLocale()).toBe("en-corporate");
    
    // Test with pl
    setLocale("pl");
    expect(getCurrentLocale()).toBe("pl");
    expect(t(I18nKeys.menu.campaign)).toBe("Kampania");

    // Test with pl-corporate
    setLocale("pl-corporate");
    expect(getCurrentLocale()).toBe("pl-corporate");
    expect(t(I18nKeys.menu.campaign)).toBe("Aktywne Kontrakty");

    // Test with en-standard
    setLocale("en-standard");
    expect(getCurrentLocale()).toBe("en-standard");
    expect(t(I18nKeys.menu.campaign)).toBe("Campaign");
  });

  it("should return a list of available locales", () => {
    const available = getAvailableLocales();
    expect(available).toContain("en-corporate");
    expect(available).toContain("en-standard");
    expect(available).toContain("pl");
    expect(available).toContain("pl-corporate");
  });

  it("should apply the locale to DOM elements with data-i18n", () => {
    document.body.innerHTML = `
      <div data-i18n="menu.subtitle">Old Subtitle</div>
      <button data-i18n="menu.campaign">Old Button</button>
    `;

    setLocale("en-corporate");
    applyLocale();
    expect(document.querySelector("[data-i18n='menu.subtitle']")?.textContent).toBe("Terminal Assets");
    expect(document.querySelector("[data-i18n='menu.campaign']")?.textContent).toBe("Active Contracts");

    setLocale("pl");
    applyLocale();
    expect(document.querySelector("[data-i18n='menu.subtitle']")?.textContent).toBe("Taktyczna Walka Drużynowa");
    expect(document.querySelector("[data-i18n='menu.campaign']")?.textContent).toBe("Kampania");
  });

  it("should apply the locale to DOM elements (legacy compatibility)", () => {
    document.body.innerHTML = `
      <button id="btn-menu-campaign" data-i18n="menu.campaign">Old Text</button>
      <div class="menu-subtitle" data-i18n="menu.subtitle">Old Subtitle</div>
      <select id="mission-type">
        <option value="Default">Old Default</option>
      </select>
    `;

    setLocale("en-corporate");
    applyLocale();
    expect(document.getElementById("btn-menu-campaign")?.textContent).toBe("Active Contracts");
    expect(document.querySelector(".menu-subtitle")?.textContent).toBe("Terminal Assets");
    
    // Test select options manual update (fallback logic)
    expect(document.querySelector("#mission-type option[value='Default']")?.textContent).toBe("Standard Protocol");

    setLocale("pl");
    applyLocale();
    expect(document.getElementById("btn-menu-campaign")?.textContent).toBe("Kampania");
  });

  it("should fall back to en-standard translation if key is missing in current locale", () => {
    const key = I18nKeys.menu.campaign;
    const originalValue = pl[key];
    
    // Temporarily delete the key from pl locale
    delete (pl as any)[key];
    
    setLocale("pl");
    // Should fall back to en-standard's value: "Campaign"
    expect(t(key)).toBe("Campaign");
    
    // Restore the key
    (pl as any)[key] = originalValue;
  });

  it("should support parameter interpolation for nested property paths", () => {
    const template = "Hello {u.name} with HP {u.stats.hp}";
    const result = t(template as any, { u: { name: "Bob", stats: { hp: 100 } } });
    expect(result).toBe("Hello Bob with HP 100");
  });
});
