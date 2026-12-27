# src/engine/ai

This directory contains autonomous behavior logic for both enemies and soldiers.

## Behaviors (Decomposed UnitAI)

The `UnitAI` manager has been decomposed into modular behavior classes located in `src/engine/ai/behaviors/`:

- `SafetyBehavior.ts`: Handles retreat (Low HP), grouping up (Isolated), and tactical kiting (AVOID mode) logic. Now implements pathfind-based retreat to waypoints >= 5 tiles away in AVOID mode, prioritizing LOS maintenance to primary threats as specified in ADR 0056. Fallbacks to greedy neighbor hopping if no waypoint is found. Implements plan commitment for "Kiting", "Retreating", and "Grouping" plans (Priority 0).
- `InteractionBehavior.ts`: Handles active interactions (Loot Pickup, Objective Collection, Extraction) when at target. Now enforces extraction priority by only auto-extracting autonomous units if the map is fully discovered or if an explicit EXTRACT command is given.
- `CarryGroupBehavior.ts`: Search & Recover once an Artifact is held: keeps the squad beside the slowest carrier and takes them out together. The objective rules it shares with `ItemDistributionService` are in `../carryDuty.ts` (Priority 1.5).
- `WoundedBehavior.ts`: A badly wounded soldier falls back to the nearest squadmate, or extracts when none is left; `../woundedDuty.ts` says who does (Priority 1.7).
- `squadMoves.ts`: Walking, holding and extraction orders shared by the two squad behaviours.
- `CombatBehavior.ts`: Handles engagement policies and tactical movement (Rush, Retreat, Stand Ground) during combat. Skips processing if unit is currently extracting or in AVOID mode (delegated to SafetyBehavior).
- `ObjectiveBehavior.ts`: Handles opportunistic and long-range pathfinding to loot, objectives, and extraction points. Now automatically issues a PICKUP command when at an objective target to prevent exploration distraction. Skips processing if unit is currently extracting. Utilizes `MapUtils.resolveObjectivePosition` to centralize objective position resolution logic. Now implements plan commitment for "Recovering" and "Hunting" plans (Priority 3).
- `ExplorationBehavior.ts`: Handles autonomous map discovery when no other tasks are prioritized. Skips processing if unit is currently extracting. Now implements plan commitment for "Exploring" plans (Priority 4).
- `VipBehavior.ts`: Specialized AI for VIP units (Rescue and Escort/Flee logic).
- `Behavior.ts`: Common generic interface for all behavior classes, supporting narrowed context types.
- `BehaviorUtils.ts`: Shared utility functions for behaviors (distance calculations, exploration helpers).

## Behavior Context Interfaces

To adhere to the Interface Segregation Principle (ISP), behaviors now use specialized context interfaces defined in `src/engine/interfaces/AIContext.ts` instead of the monolithic `AIContext`:

- `BehaviorContext`: Base context with general map info (`totalFloorCells`), coordination state (`claimedObjectives`), and common utilities.
- `ObjectiveContext`: Context for item/objective discovery and assignments.
- `ExplorationContext`: Context for map exploration and cell claims.

Each behavior specifies its required context (e.g., `Behavior<BehaviorContext & ObjectiveContext>`).

## Files

- `EnemyAI.ts`: Implements logic for standard enemy archetypes (roaming, chasing, attacking).
- `RangedKiteAI.ts`: Specialized AI for ranged enemies (like Spitters) that try to maintain distance from targets.
- `LurkerAI.ts`, `ambushCells.ts`: Ambush enemy and its choice of waiting cell.
- `MarksmanAI.ts`: Ranged enemy that aims in the open before each shot and relocates.
- `BroodTenderAI.ts`: Enemy support that heals wounded aliens.
- `walkDistances.ts`: Walking distance to reachable cells, shared by the newer enemies.
- `VipAI.ts`: Core decision logic for VIP units, delegated to by `VipBehavior`. Now prioritizes absolute distance to extraction/safety when fleeing.

## Functionality

- **Decision Making**: AI determines unit actions based on the current `WorldState` and their specific archetype.
- **Pathing**: Leverages `Pathfinder` to navigate toward targets or exploration goals.
- **Policies**: Supports different engagement policies (e.g., `ENGAGE`, `IGNORE`, and `AVOID`). `AVOID` mode enables tactical kiting while maintaining line-of-sight. `IGNORE` mode allows firing while moving without engaging in tactical positioning.

## Connections

- Used by `src/engine/managers/UnitManager.ts` and `src/engine/managers/EnemyManager.ts` to update unit intents during each tick.
- Depends on `src/engine/Pathfinder.ts` and `src/shared/types.ts`.

## Related ADRs

- [ADR 0006: Autonomous Agent Architecture](../../../docs/adr/0006-autonomous-agent-architecture.md)
- [ADR 0023: Refactor UnitAI (Behavior Decomposition)](../../../docs/adr/0023-refactor-unit-ai.md)
- [ADR 0056: Committed AI Plans](../../../docs/adr/0056-committed-ai-plans.md)
