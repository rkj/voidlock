# Balance Specification

The game is meant to be **punishing but fair**. This page states what that
means as rules, and how it is measured. Exact odds cannot be computed, so
automated players measure them.

## 1. Rules

1. **No impossible missions.** No mission is unwinnable at its start.
1. **No impossible campaigns.** With a perfect strategy and perfect knowledge,
   every campaign can be won.
1. **The odds curve with difficulty.** They fall as the difficulty rises.
1. **A campaign has many missions.** A competent player therefore wins well
   over half of the missions on the standard difficulty.
1. **Failure has causes.** Bad luck, a bad decision, poor upgrades or a mission
   that is too hard make it easy to fail.

Numeric targets: set after the baseline.

## 2. The automated players

Both play the same seeds with the same legal loadout (at most two of each item
type, as the equipment screen allows).

- **Autonomous:** starts the mission and gives no order. It shows what the
  squad does on its own.
- **Tactical:** a competent player, not an optimal one. It sees what the client
  sees, with fog of war, gives only commands a player can give, gives at most
  one every 500 simulated milliseconds and never pauses. It follows these rules
  in order:
  1. Grenade a visible hive, or two or more visible enemies in the same or
     neighbouring cells. Never a cell that holds a soldier.
  1. Medkit on a soldier at or below 45% health who has no enemy in sight.
  1. Extract everyone once the objectives are done or carried, and extract the
     survivors when the mission can no longer be won.
  1. Send a free soldier to each visible item, reach the VIP and escort it out.
  1. Engage by default; ignore enemies while hauling an artifact or the VIP out.
  1. Call back a soldier more than 4 cells from the squad's centre.
  1. Hold overwatch before entering a room that has a single door.
  1. Explore.

Neither player is perfect, so their win rates are floors for rules 1 and 2. A
lost mission does not show that the mission could not be won.

Not played by either: mines, sentries, scanners, stimpacks, gear and weapon
purchases, closing or locking doors, retreating a badly hurt squad from a
mission that can still be won, and tactical pause.

## 3. The measuring tools

### 3.1 Mission sweep

Single missions by difficulty (the four campaign presets), campaign stage,
mission type, map size and player, on paired seeds, with the campaign's four
starting soldiers. Stages are ranks of a short campaign: opening (rank 0),
middle (2), late (4) and boss (6), each with that rank's map size and enemy
count. The squad is not upgraded with the stage.

It records wins, losses, timeouts (8 simulated minutes) and exceptions
separately, time to win, dead marines (the VIP is not a marine) and credits.

### 3.2 Campaign runner

Whole short campaigns through the real campaign manager, prologue skipped.

- **Nodes:** with four fit soldiers it takes the fight, otherwise a shop or
  event.
- **Spending:** heal the wounded until four are fit, then recruit (on Clone,
  revive a promoted soldier instead when it can pay); then top grenades and
  medkits up to two while the manager allows the purchase.
- **Events:** take a free reward; answer a distress call only with four fit.
- **Simulation retries:** up to three, with new dice on the same map.
- **Supplies:** what the squad used is gone.

It records per node the credits before and after, the soldiers fit, spending by
kind and reward, and per campaign the result, depth and cause of defeat.

## 4. How to run

Each runner takes `--shard i/n`, `--merge` and `--out`, and records the commit
(`--commit` where there is no `.git`). The same code and flags give
byte-identical JSON.

```bash
npx tsx --tsconfig ./tsconfig.json src/harness/MissionSweep.ts --out missions.json
npx tsx --tsconfig ./tsconfig.json src/harness/CampaignRunner.ts --out campaigns.json
npx tsx --tsconfig ./tsconfig.json src/harness/BalanceReport.ts \
  --missions missions.json --campaigns campaigns.json --out report.md
```

Flags for the sweep: `--seeds` (per difficulty, stage and mission type),
`--boss-seeds`, `--difficulties`, `--stages`, `--missions`, `--players`,
`--sizes`, `--length short|long`. For campaigns: `--campaigns`,
`--difficulties`, `--players`, `--length`.

A full default sweep is about 4,000 missions and takes a few CPU-hours, so
shard it. A runner can also be bundled into one file for a machine without
`node_modules`; keep the file's name (`MissionSweep.mjs`):

```bash
npx esbuild src/harness/MissionSweep.ts --bundle --platform=node \
  --format=esm --tsconfig=tsconfig.json --outfile=MissionSweep.mjs
```

## Baselines

The first baseline is commit `d8a97192`, in
`/mnt/nfs-lithium-public/rkj/games/t3-games/captures/voidlock-balance/baseline-d8a97192/`
(`report.md` and the raw JSON). Its tactical player is weak on ExtractArtifacts and
EscortVIP (bead filed), so do not set targets for those two from it.
