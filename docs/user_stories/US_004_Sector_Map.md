# US_004: Strategic Navigation

## Persona & Goal

As a Commander, I want to plan my route through the sector so that I can reach the Boss node with maximum resources.

## Prerequisites

- Sector Map active.
- Previous mission completed (at least one Rank 1 node cleared).

## Action List

1. Observe the Sector Map -> Branching paths between ranks are visible.
1. Observe connections -> Lines must NEVER cross (no 'X' shapes).
1. Click an accessible node in the next Rank -> Node is highlighted, "Launch" becomes available.
1. Observe node icons -> Elite nodes have Skulls, Boss node is unique.

## Visual Acceptance Criteria

- Current position is clearly marked with a glowing, pulsing indicator.
- Unreachable nodes are dimmed or grayed out.
- Lines between nodes are smooth Bézier curves (not straight segments or raw pixels).
- Node icons are visually distinct per type (Combat: swords, Elite: skull, Boss: unique/larger, Shop: bag, Event: question mark).
- Node types use distinct accent colors, not just monochrome icons.
- Nodes with bonus loot show small pip indicators below them.
- The map scales to fill the viewport at any resolution (desktop, tablet, mobile).
- On mobile, the map is horizontally scrollable with touch-friendly node sizes (≥44px).
