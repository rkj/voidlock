import { expect, it } from "vitest";
import { ObjectivesPanel } from "@src/renderer/ui/panels/HUDPanels";
import { UnitState } from "@src/shared/types";
import { createMockGameState, createMockUnit } from "@tests/helpers/MockFactory";

it("voidlock-6hcgt: checks extraction only after all living soldiers get out", () => {
  const panel = new ObjectivesPanel();
  const state = createMockGameState({
    units: [
      createMockUnit({ state: UnitState.Extracted }),
      createMockUnit({ state: UnitState.Idle }),
      createMockUnit({ state: UnitState.Idle }),
      createMockUnit({ state: UnitState.Idle }),
    ],
  });
  state.map.extraction = { x: 0, y: 0 };
  const extraction = () => panel.getObjectivesData(state).find((row) => row.id === "extraction");
  expect(extraction()).toMatchObject({ icon: "○", text: expect.stringContaining("1/4") });

  state.units[1].state = UnitState.Extracted;
  state.units[2].state = UnitState.Dead;
  state.units[3].state = UnitState.Dead;
  expect(extraction()).toMatchObject({ icon: "✔", text: expect.stringContaining("2/2") });
});
