/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi } from "vitest";
import { MenuController } from "@src/renderer/MenuController";
import { InputOrchestrator } from "@src/renderer/app/InputOrchestrator";
import type { InputOrchestratorConfig } from "@src/renderer/app/InputOrchestrator";
import type { GameClient } from "@src/client/GameClient";
import {
  createMockGameState,
  createMockUnit,
} from "@tests/helpers/MockFactory";
import { asUnitId } from "@src/shared/types/ids";
import { UnitState } from "@src/shared/types";

const units = [
  createMockUnit({ id: asUnitId("dead"), tacticalNumber: 1, state: UnitState.Dead, pos: { x: 0.5, y: 0.5 } }),
  createMockUnit({ id: asUnitId("s1"), tacticalNumber: 2, pos: { x: 1.5, y: 1.5 } }),
  createMockUnit({ id: asUnitId("s2"), tacticalNumber: 3, pos: { x: 2.5, y: 1.5 } }),
];
const state = createMockGameState({ status: "Playing", units });

function setup() {
  const applyCommand = vi.fn();
  const menu = new MenuController({ applyCommand } as Partial<GameClient> as GameClient);
  const orchestrator = new InputOrchestrator({
    menuController: menu,
    hudManager: { update: vi.fn() } as Partial<InputOrchestratorConfig["hudManager"]> as InputOrchestratorConfig["hudManager"],
    missionRunner: {
      getCurrentGameState: () => state,
      updateUI: vi.fn(),
      getSelectedUnitId: () => null,
      setSelectedUnitId: vi.fn(),
    } as Partial<InputOrchestratorConfig["missionRunner"]> as InputOrchestratorConfig["missionRunner"],
  } as Partial<InputOrchestratorConfig> as InputOrchestratorConfig);
  // Hold: waits for the units that should stop.
  menu.handleMenuInput("1", state);
  menu.handleMenuInput("5", state);
  return { menu, orchestrator, applyCommand };
}

describe("regression voidlock-p9gmv: a soldier card lost the pending command", () => {
  it.each([false, true])("completes it as the number key does (shift: %s)", (shift) => {
    const byKey = setup();
    byKey.menu.handleMenuInput("3", state, shift);
    const byCard = setup();

    byCard.orchestrator.onUnitClick(units[2], shift);

    expect(byCard.applyCommand.mock.calls).toEqual(byKey.applyCommand.mock.calls);
    expect(byCard.applyCommand).toHaveBeenCalledOnce();
    expect(byCard.menu.menuState).toBe("ACTION_SELECT");
  });

  it("completes it for a unit clicked on the map behind a dead one", () => {
    const { menu, applyCommand } = setup();

    menu.handleCanvasClick({ x: 2, y: 1 }, state);

    expect(applyCommand).toHaveBeenCalledWith(
      expect.objectContaining({ unitIds: ["s2"] }),
    );
  });
});
