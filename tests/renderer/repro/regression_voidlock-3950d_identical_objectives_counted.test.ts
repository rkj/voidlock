// @vitest-environment jsdom
/**
 * A mission with three things to recover listed three identical rows, so the
 * player could not tell which was done or how many were left (voidlock-3950d).
 */
import { describe, it, expect } from "vitest";
import { ObjectivesPanel } from "@src/renderer/ui/panels/HUDPanels";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";
import type { GameState, Objective } from "@src/shared/types";

const recover = (id: string, state: Objective["state"]) =>
  ({ id, kind: "Recover", state, targetCell: { x: 1, y: 2 } }) as Objective;

const rows = (objectives: Objective[], debugOverlayEnabled = false) =>
  new ObjectivesPanel().getObjectivesData({
    settings: { debugOverlayEnabled },
    objectives,
    units: [],
  } as Partial<GameState> as GameState);

const label = () => t(I18nKeys.mission.type.recover);

describe("voidlock-3950d: objectives of the same kind", () => {
  it("are one row with a count", () => {
    const drawn = rows([recover("a", "Completed"), recover("b", "Pending"), recover("c", "Pending")]);

    expect(drawn.map((r) => [r.text, r.state])).toEqual([[`${label()} (1/3)`, "Pending"]]);
  });

  it("are done when all are, and failed when one is", () => {
    expect(rows([recover("a", "Completed"), recover("b", "Completed")])[0].state).toBe("Completed");
    expect(rows([recover("a", "Completed"), recover("b", "Failed")])[0].state).toBe("Failed");
  });

  it("keep a lone objective without a count", () => {
    expect(rows([recover("a", "Pending")])[0].text).toBe(label());
  });

  it("stay apart when the debug overlay gives their places", () => {
    expect(rows([recover("a", "Pending"), recover("b", "Pending")], true)).toHaveLength(2);
  });
});
