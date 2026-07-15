# tests/data

Static fixtures consumed by tests. Goldens are named after their consuming
test file: `<TestName>.<description>.<ext>`.

| Fixture | Consumed by |
|---|---|
| `goldens/broken_walls.6x6-dense-bad.json` (+`.png` visual) | `tests/engine/repro/broken_walls.test.ts` |
| `goldens/PlacementValidator_Loot.7x7-item-in-corridor.json` | `tests/engine/mapgen/PlacementValidator_Loot.test.ts` |
| `goldens/broken_map_golden.json` / `.txt` | `tests/engine/repro/regression_voidlock-golden.test.ts` (regenerate via `scripts/update_golden.ts` / `scripts/update_all_goldens.ts`) |
| `weird_fight.json` | `tests/engine/repro/regression_voidlock-zkhz_invincible_combat.test.ts` (legacy world-state dump, exercises the gridState migration shim) |
| `map_16x16.txt` | Output of `scripts/TreeShipGenerator_dump.ts` (debug dump target) |
| `map1.json`, `map2.json`, `map_2x2_debug.json`, `map-screenshot.json`, `*.jpg` | Manual debugging aids for the map viewer (`npm run map-viewer`); not referenced by automated tests |

Generator ASCII goldens live next to their tests in
`tests/engine/generators/snapshots/` (regenerate via
`scripts/update_all_goldens.ts`). Snapshot-writing tests create a missing
golden on first run and compare on subsequent runs.

When adding a fixture: name it after the consuming test and add a row here.
Delete fixtures when their consuming test goes away.
