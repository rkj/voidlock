import { ItemLibrary } from "@src/shared/types";

/** Whether a squad set out with something that places a sentry. */
export function carriesSentry(inventory: { [itemId: string]: number }): boolean {
  return Object.entries(inventory).some(
    ([id, count]) => count > 0 && ItemLibrary[id]?.action === "Sentry",
  );
}
