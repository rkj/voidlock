/** @vitest-environment jsdom */
import { expect, it } from "vitest";
import { CampaignEvents } from "@src/content/CampaignEvents";
import { InputDispatcher } from "@src/renderer/InputDispatcher";
import { EventModal } from "@src/renderer/ui/EventModal";
import { ModalService } from "@src/renderer/ui/ModalService";

it("voidlock-9578c: explains the survivor estimate and the separate chance of ambush", () => {
  const event = CampaignEvents.find((candidate) => candidate.id === "distress_signal");
  if (!event) throw new Error("Missing rescue event");
  const dispatcher = new InputDispatcher();
  void new EventModal(new ModalService(dispatcher), () => {}, { scrap: 0, intel: 0 }).show(event);
  const description = document.querySelector(".event-choice-desc")?.textContent;
  expect(description).toMatch(/64%.*estimate/);
  expect(description).toMatch(/30%.*ambush/);
  document.getElementById("modal-container")?.remove();
});
