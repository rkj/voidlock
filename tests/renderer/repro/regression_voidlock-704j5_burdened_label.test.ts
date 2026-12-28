// @vitest-environment jsdom
/** The label under a soldier who carries something was English in every locale. */
import { describe, it, expect, afterEach } from "vitest";
import { UnitLayer } from "@src/renderer/visuals/UnitLayer";
import { setLocale } from "@src/renderer/i18n";
import { scene, state, soldier } from "../visuals/enemyScene";

afterEach(() => setLocale("en-corporate"));

describe("voidlock-704j5: the Burdened label", () => {
  it.each([
    ["en-corporate", "Burdened"],
    ["en-standard", "Burdened"],
    ["pl-corporate", "Obciążony"],
    ["pl", "Obciążony"],
  ])("is drawn in %s as %s", (locale, label) => {
    setLocale(locale);
    const { shared, context, ctx } = scene();
    const carrier = {
      ...soldier("u1", { x: 1.5, y: 1.5 }),
      carriedObjectiveId: "obj-main",
    };
    new UnitLayer(shared).draw(ctx, state({ units: [carrier] }));
    expect(context.fillText.mock.calls.map((call) => call[0])).toContain(label);
  });
});
