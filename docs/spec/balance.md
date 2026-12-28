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
  1. Stimpack on a soldier at or below 45% health, under fire or not.
  1. **Retreat:** with fewer than half the squad alive, or every soldier left
     below 40% health and no medkit, and objectives still open, extract the
     survivors. They live although the mission is lost.
  1. **Convoy.** Once something is carried, all move together: one soldier
     leads (one with free hands while objects are still on the floor, then the
     carrier farthest from the exit), everyone else escorts the leader, and the
     leader waits for anyone more than 3 cells behind. A freed VIP is escorted
     by everyone once the exit is known.
  1. Extract everyone once the objectives are done, or once the mission can no
     longer be won.
  1. Send a free soldier to each visible item (light ones before artifacts),
     and one to the VIP.
  1. Engage by default; a carrier under an extract order ignores enemies.
  1. Call back a soldier more than 4 cells from the squad's centre.
  1. At the only door of an unseen room: lay a mine in front of it, set a sentry
     one step back, then hold overwatch.
  1. Explore.

The sweep's default squad carries only medkits and grenades, so the mine,
sentry and stimpack rules act only with `--loadout` or in a campaign.

Neither player is perfect, so their win rates are floors for rules 1 and 2. A
lost mission does not show that the mission could not be won.

Not played: scanners (no simple rule says where to look), weapon and armour
purchases (which is better is guesswork), closing or locking doors and tactical
pause.

The engine lets no unit fire while under an extract order, so "extract" is a
sprint. The convoy walks and shoots but is slower, and on ExtractArtifacts it
did worse than sprinting in trials.

## 3. The measuring tools

### 3.1 Mission sweep

Single missions by difficulty (the four campaign presets), campaign stage,
mission type, map size and player, on paired seeds, with the campaign's four
starting soldiers. Stages are ranks of a short campaign: opening (rank 0),
middle (2), late (4) and boss (6), each with that rank's map size and enemy
count. The squad is not upgraded with the stage.

It records wins, losses, timeouts (8 simulated minutes) and exceptions
separately, time to win, dead marines (the VIP is not a marine) and credits.

It also records how far each mission's objectives got (done or in a soldier's
hands), the marines who died after all of them first were, the living enemies at
30, 60, 90 and 120 seconds and what appeared by type. The report tabulates
these.

### 3.2 Campaign runner

Whole short campaigns through the real campaign manager, prologue skipped.

- **Nodes:** with four fit soldiers it takes the fight, otherwise a shop or
  event.
- **Spending:** heal the wounded until four are fit, then recruit (on Clone,
  revive a promoted soldier instead when it can pay); then top grenades and
  medkits up to two while the manager allows the purchase; then mines,
  stimpacks and one kind of sentry, if unlocked, while a recruit's price is
  left over.
- **Events:** take a free reward; answer a distress call only with four fit.
- **Simulation retries:** new dice on the same map; the campaign is given up
  after 12 losses of one mission.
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

## 5. Trying a tuning value

Both runners take `--override key=number`, any number of times; the result
file records them. The sweep also takes `--loadout mine=2,medkit=1`.

| Key | Reaches |
|---|---|
| `rules.<k>` or `rules.<Difficulty>.<k>` | `baseEnemyCount`, `enemyGrowthPerMission`, `startingScrap` (campaigns) |
| `mission.startingPoints`, `mission.startingThreatLevel` | the opening enemy budget and threat, also at depth 0 |
| `constants.<GROUP>.<KEY>` | `GameConstants`: `DIRECTOR` (turn length, threat per turn, wave budget growth and cap, tier thresholds, tier costs), `SCRAP_REWARDS`, `XP_REWARDS`, `ITEMS`, `MISSION_SCALING`, `HIVE`, `COMBAT`, `AI`, `MOVEMENT` |
| `campaign.<KEY>` | recruit, revive and heal prices, roster sizes |
| `item.<id>.<k>`, `weapon.<id>.<k>` | prices and numbers of items and weapons |
| `enemy.<type>.<k>`, `archetype.<id>.<k>` | enemy and soldier numbers, such as `enemy.xeno-mite.hp` |
| `introduction.<type>.<k>`, `roster.<type>=1` | when the newer enemies (`lurker`, `acid-marksman`, `brood-tender`) may spawn, and whether they do |

These cannot be changed without editing the game: which enemy types belong to
which threat tier, the cost of an original enemy type on its own (only the three
tier costs), the shape of the wave formula, no opening enemies at depth 0
(except through `mission.startingPoints`), `constants.ENGINE.*`, event costs
and rewards, the sector map's node mix, and the loot on a map.
`resourceScarcity` has no effect in the game, and `difficultyScaling` changes
only a node's shown difficulty.

Compare two result files on the same seeds, case by case:

```bash
npx tsx --tsconfig ./tsconfig.json src/harness/CompareReport.ts \
  --a before.json --b after.json --out compare.md
```

When the engine's seeds or maps have changed, the same seed is no longer the
same mission. Add `--unpaired` to compare rates per cell and mark differences
beyond sampling noise (about 95%, so some one cell in twenty is marked by
chance).

## Baselines

The first baseline is commit `d8a97192`, in
`/mnt/nfs-lithium-public/rkj/games/t3-games/captures/voidlock-balance/baseline-d8a97192/`
(`report.md` and the raw JSON). Its tactical player is weak on ExtractArtifacts and
EscortVIP (bead filed), so do not set targets for those two from it.

The second is commit `1018dbe9`, in `baseline-1018dbe9/` beside it, with a
case-by-case comparison. EscortVIP is usable there. ExtractArtifacts still is
not (the convoy does worse than sprinting out), and mines and a sentry used
together lose missions.

The third is commit `c2a9450b` (`baseline-c2a9450b/`), on the engine with the
new seed mixing. It adds when missions are lost, deaths after the objectives are
secured (most deaths in won missions) and what the Director spawned.
