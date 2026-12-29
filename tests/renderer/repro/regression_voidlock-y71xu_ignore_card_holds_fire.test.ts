/** @vitest-environment jsdom */
import { expect, it } from "vitest";
import { asWorldPos, CommandType, UnitState } from "@src/shared/types";
import { SoldierWidget } from "@src/renderer/ui/SoldierWidget";
import { createMockUnit } from "@tests/helpers/MockFactory";

it("voidlock-y71xu: reports holding fire when an Ignore policy supersedes attack state", () => {
  const unit = createMockUnit({
    state: UnitState.Attacking,
    engagementPolicy: "IGNORE",
    activeCommand: { type: CommandType.MOVE_TO, label: "Retreating", unitIds: [], target: asWorldPos({ x: 1, y: 1 }) },
  });
  const card = SoldierWidget.render(unit, { context: "tactical" });
  expect(card.textContent).toContain("Retreating (Holding fire)");
  expect(card.textContent).not.toContain("Attacking");
});
