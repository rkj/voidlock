# src/engine/campaign

This directory contains specialized managers for the campaign mode logic, extracted from `CampaignManager` to improve maintainability and testability (ADR 0022).

## Components

- `CampaignManager.ts`: Orchestrates the strategic layer, managing persistent state, squad roster, and sector map progression. It is managed by `AppServiceRegistry` and uses a `StorageProvider` for persistence. Now incorporates global meta-unlocks (Archetypes, Items) from `MetaManager` when starting a new campaign.
- `MetaManager.ts`: Manages global statistics and persistent meta-progression (Intel, Unlocks) tracked across all campaigns. It is managed by `AppServiceRegistry` and uses a `StorageProvider` for persistence. Supports spending Intel to unlock Archetypes and Item licenses globally.
- `RosterManager.ts`: Handles all roster-related operations, including recruitment, healing, revival, equipment assignment, and renaming soldiers. Now utilizes `SoldierFactory` for uniform soldier generation.
- `SoldierFactory.ts`: Centralizes the creation of `CampaignSoldier` entities from archetypes, ensuring consistency across recruitment, initial roster generation, and narrative events (ADR 0055).
- `MissionReconciler.ts`: Manages the reconciliation of mission results with the campaign state, including XP gain, level ups, loss rules per difficulty and bankruptcy checks. A spent node is never paid twice. Returns what the report did (`MissionOutcome`). Ensures `intelGained` is correctly propagated to both the per-campaign state and global meta-stats.
- `NodeProgression.ts`: Spends a node, opens the next ones and rests the wounded.
- `Bankruptcy.ts`: Decides whether a soldier can still be fielded, including by way of shop and event nodes.
- `CampaignLoader.ts`: Turns a stored save into a playable campaign or refuses it with a reason. Never writes.
- `DifficultyPresets.ts`: The rules of the four difficulties.
- `EventManager.ts`: Implements the logic for narrative events and player choices. Now utilizes `SoldierFactory` for uniform soldier generation in event rewards.

## Usage

These managers are typically used by the `CampaignManager` facade to perform specific domain operations while maintaining a central state and persistence layer.
