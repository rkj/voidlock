// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { EnemyArchetypeLibrary } from "@src/content/libraries";
import { setLocale } from "@src/renderer/i18n";
import { enemyDescription } from "@src/renderer/i18n/enemyName";
import { EnemyIntelPanel } from "@src/renderer/ui/panels/HUDPanels";
import { EnemyType } from "@src/shared/types";
import { enemy, state } from "../visuals/enemyScene";

afterEach(() => {
  localStorage.clear();
  setLocale("en-corporate");
});

it.each(["en-corporate", "en-standard", "pl", "pl-corporate"] as const)(
  "voidlock-20pfb: %s describes every content archetype",
  (locale) => {
    setLocale(locale);
    for (const { type } of Object.values(EnemyArchetypeLibrary)) {
      const text = enemyDescription(type);
      expect(text, type).toBeTruthy();
      expect(text).not.toMatch(/enemy\.description|\b(?:xeno|acid)-[a-z]+\b/i);
      expect(text!.split(/[.!?]/).filter((part) => part.trim())).toHaveLength(2);
    }
  },
);

it("voidlock-20pfb: sights a contact only when visible and remembers it across missions", () => {
  const announce = vi.fn();
  const panel = new EnemyIntelPanel(undefined, announce);
  const root = document.createElement("div");
  const lurker = enemy("one", EnemyType.Lurker, { x: 2.5, y: 1.5 });
  const snapshot = state({ enemies: [lurker] }, [0, 1]);
  panel.update(root, snapshot);
  expect(announce).not.toHaveBeenCalled();

  const visible = state({ enemies: [lurker] }, [2]);
  panel.update(root, visible);
  expect(announce).toHaveBeenCalledOnce();
  expect(announce).toHaveBeenCalledWith(expect.stringContaining("New contact: Lurker."));
  expect(root.querySelector("summary")?.getAttribute("title")).toContain("waits behind doors");
  const entry = root.querySelector("details")!;
  entry.open = true;
  panel.update(root, { ...visible, enemies: [{ ...lurker, hp: 5 }] });
  expect(root.querySelector("details")).toBe(entry);
  expect(entry.open).toBe(true);

  new EnemyIntelPanel(undefined, announce).update(document.createElement("div"), visible);
  expect(announce).toHaveBeenCalledOnce();
});
