/** @vitest-environment jsdom */
import { afterEach, expect, it } from "vitest";
import { applyLocale, setLocale } from "@src/renderer/i18n";
import { HUDTopBar } from "@src/renderer/ui/HUD";
import { SoldierWidget } from "@src/renderer/ui/SoldierWidget";
import { asWorldPos, CommandType, UnitState } from "@src/shared/types";
import { createMockUnit } from "@tests/helpers/MockFactory";

afterEach(() => {
  document.body.innerHTML = "";
  setLocale("en-corporate");
});

it.each(["pl", "pl-corporate"])("voidlock-kb4rl: %s localizes existing HUD controls and tactical cards", (locale) => {
  const bar = HUDTopBar();
  document.body.append(bar as HTMLElement);
  setLocale(locale);
  applyLocale();
  for (const word of ["Time", "Swarm Activity Index", "Speed", "Abort Operation"]) {
    expect(bar.textContent).not.toContain(word);
  }
  expect(bar.textContent).toContain("Czas:");

  const unit = createMockUnit({
    state: UnitState.Attacking,
    activeCommand: { type: CommandType.MOVE_TO, label: "Engaging", unitIds: [], target: asWorldPos({ x: 1, y: 1 }) },
  });
  const card = SoldierWidget.render(unit, { context: "tactical" });
  for (const word of ["LH:", "RH:", "Engaging", "Attacking"]) {
    expect(card.textContent).not.toContain(word);
  }
  expect(card.textContent).toContain("LR:");
  expect(card.textContent).toContain("PR:");
});
