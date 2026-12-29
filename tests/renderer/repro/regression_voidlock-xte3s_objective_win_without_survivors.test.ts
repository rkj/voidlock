/** @vitest-environment jsdom */

import { afterEach, expect, it } from "vitest";
import { ObjectivesPanel } from "@src/renderer/ui/panels/HUDPanels";
import { MissionType, UnitState } from "@src/shared/types";
import { createMockGameState, createMockUnit } from "@tests/helpers/MockFactory";

import { newApp, closeApp, nav, report } from "@tests/renderer/navigation/harness";
import type { GameApp } from "@src/renderer/app/GameApp";

let app: GameApp;
afterEach(() => closeApp(app));

it.each([MissionType.RecoverIntel, MissionType.DestroyHive])(
  "voidlock-xte3s: %s can succeed without a survivor and explains the result",
  async (missionType) => {
    const state = createMockGameState({
      missionType,
      status: "Won",
      units: [createMockUnit({ state: UnitState.Dead })],
    });
    state.map.extraction = { x: 0, y: 0 };
    const explanation = "Objective complete. Nobody got out.";
    expect(new ObjectivesPanel().getObjectivesData(state)).toContainEqual(
      expect.objectContaining({ id: "extraction", text: explanation, icon: "✘" }),
    );

    app = await newApp();
    nav(app).switchScreenWithArgs({
      id: "debrief",
      force: true,
      showArgs: [{
        ...report(),
        soldierResults: [{
          soldierId: "lost", xpBefore: 0, xpGained: 0, kills: 0, promoted: false,
          status: "Dead", extracted: false,
        }],
      }],
    });
    expect(document.querySelector(".debrief-subheader")?.textContent).toBe(explanation);
  },
);
