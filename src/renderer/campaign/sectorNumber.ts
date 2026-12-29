import type { CampaignNode, CampaignState } from "@src/shared/campaign_types";
import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

export function sectorCount(nodes: CampaignNode[]): number {
  return nodes.reduce((count, node) => Math.max(count, node.rank + 1), 1);
}

export function sectorLabel(sector: number, total: number): string {
  return t(I18nKeys.hud.shell.sector, { sector, total });
}

export function campaignSectorLabel(state: CampaignState, selected?: CampaignNode | null): string {
  const nodes = state.nodes ?? [];
  const total = nodes.length ? sectorCount(nodes) : state.currentSector;
  const node = selected ?? (state.currentNodeId
    ? nodes.find((candidate) => candidate.id === state.currentNodeId)
    : undefined);
  return sectorLabel(node ? node.rank + 1 : Math.min(state.currentSector, total), total);
}
