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

### 1.1 Targets

Targets for the **tactical player**, set by the lead on December 27, 2026 from
the design consultant's proposal. They use the fresh starting squad, equal
weights for the regular mission types and, for completion, actual spending in
short campaigns. The two death columns cover all won missions, including those
nobody survived.

| Difficulty | Opening | Middle | Late   | Boss   | Wins with deaths | Dead per win | Short completion |
| ---------- | ------- | ------ | ------ | ------ | ---------------- | ------------ | ---------------- |
| Simulation | 96–100% | 92–97% | 87–94% | 82–92% | 10–20%           | 0.12–0.28    | 95–100%          |
| Clone      | 93–98%  | 87–93% | 81–89% | 75–85% | 20–30%           | 0.25–0.45    | 70–85%           |
| Standard   | 89–95%  | 81–88% | 74–82% | 66–76% | 30–42%           | 0.40–0.65    | 50–65%           |
| Ironman    | 83–91%  | 74–82% | 66–75% | 58–68% | 40–52%           | 0.60–0.90    | 15–30%           |

Two more rules:

- Each regular mission type is within 10 points of its stage's mean.
- On Standard, fewer than 5% of wins leave no survivor.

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
     survivors. They live although the mission is lost. It does not retreat
     while a freed VIP lives, or while the only open objective is an artifact
     that can still be carried out.
  1. **Escort.** Send the two soldiers who can reach a revealed VIP first. Once
     the VIP is free, one soldier stays as bodyguard, one other looks for the
     exit and the rest stay with the VIP. With the exit known, the others go
     three cells ahead of the VIP on the way there and stop short of the exit
     cell. The VIP is never given an order.
  1. **Fetch.** Give each visible item to the soldier with the shortest time
     through pickup, loaded walk to the exit and extraction, along discovered
     paths. The Heavy takes an artifact only when lighter soldiers are too few.
     Nothing is picked up with a visible enemy within three cells of the item or
     the soldier. Pickups, channels and rescuers are left to finish.
  1. **Carry.** Every carrier is ordered out at once. The one with the longest
     walk in time keeps a free gun within two path cells and waits only for
     that; the gun stops short of the exit cell. While items are still on the
     floor one soldier covers and the others look. Nobody is told to hold fire.
  1. Extract everyone once the objectives are done, or once the mission can no
     longer be won.
  1. Call back a soldier more than 4 cells from the squad's centre.
  1. At the only door of an unseen room: lay a mine in front of it, or set a
     sentry, never both in one mission, then hold overwatch.
  1. Explore.

`--override player.rules=0` brings back the earlier rules for items and the
VIP (the "convoy": one soldier leads, everyone escorts the leader, the player
tells a carrier under an extract order to ignore enemies, and it lays a mine
and sets a sentry together).

Since commit `34a4ce65` (`voidlock-qe3p6`) a soldier under an extract order
fires by their engagement policy, as under a move order. Baselines before it
measured an extract order as a sprint without fire. Since `voidlock-ellua` a
channelling soldier shoots back too.

The sweep's default squad carries only medkits and grenades, so the mine,
sentry and stimpack rules act only with `--loadout` or in a campaign.

Neither player is perfect, so their win rates are floors for rules 1 and 2. A
lost mission does not show that the mission could not be won.

Not played: scanners (no simple rule says where to look), weapon and armour
purchases (which is better is guesswork), closing or locking doors and tactical
pause.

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
30, 60, 90 and 120 seconds and what appeared by type and when. It times the
VIP's rescue, each item's pickup and delivery and the hive's death, and marks a
VIP who died without being freed. The report tabulates these, and beside every
win rate gives the wins that brought a soldier out and those nobody survived.

### 3.2 Campaign runner

Whole short campaigns through the real campaign manager, prologue skipped.

- **Nodes:** with four fit soldiers it takes the fight, otherwise a shop or
  event.
- **Spending:** heal the wounded until four are fit, then recruit (on Clone,
  revive a promoted soldier instead, but only if the money left still fills
  every other empty place); then top grenades and medkits up to two while the
  manager allows the purchase; then mines and stimpacks, if unlocked, while a
  recruit's price is left over. No sentries: with mines they lose missions.
- **Economy:** the preset's. Where it is Limited (Ironman) the runner buys no
  supplies before a mission, only at a Supply Depot it happens to visit, at full
  price; it does not route towards depots. `--economy open` lets every
  difficulty buy before each mission, which is what the ready room's supply list
  did at commit `e9196d92` whatever the setting.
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

| Key                                                     | Reaches                                                                                                                                                                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `rules.<k>` or `rules.<Difficulty>.<k>`                 | `baseEnemyCount`, `enemyGrowthPerMission`, `startingScrap` (campaigns), `turnDurationMs`, `bossHiveHp`, `bossRoomMaxSteps`                                                                                         |
| `player.rules`                                          | 0 for the convoy rules, 1 for the current ones (section 2)                                                                                                                                                         |
| `player.holdCarriers`, `player.rushHive`                | 1 turns on a newer tactic: carriers stay with the search; two shooters go to a firing position on a seen hive                                                                                                      |
| `mission.startingPoints`, `mission.startingThreatLevel` | the opening enemy budget and threat, also at depth 0                                                                                                                                                               |
| `constants.<GROUP>.<KEY>`                               | `GameConstants`: `DIRECTOR` (turn length, threat per turn, wave budget growth and cap, tier thresholds, tier costs), `SCRAP_REWARDS`, `XP_REWARDS`, `ITEMS`, `MISSION_SCALING`, `HIVE`, `COMBAT`, `AI`, `MOVEMENT` |
| `campaign.<KEY>`                                        | recruit, revive and heal prices, roster sizes                                                                                                                                                                      |
| `item.<id>.<k>`, `weapon.<id>.<k>`                      | prices and numbers of items and weapons                                                                                                                                                                            |
| `enemy.<type>.<k>`, `archetype.<id>.<k>`                | enemy and soldier numbers, such as `enemy.xeno-mite.hp`                                                                                                                                                            |
| `introduction.<type>.<k>`, `roster.<type>=1`            | when the newer enemies (`lurker`, `acid-marksman`, `brood-tender`, `breacher`, `signal-leech`) may spawn, and whether they do                                                                                      |

These `DIRECTOR` switches (ai.md, section 3) are off at their defaults:

| Key                                               | Default | Proposed |
| ------------------------------------------------- | ------- | -------- |
| `constants.DIRECTOR.STARTING_POINTS_BY_MAP_WIDTH` | 0       | 1        |
| `constants.DIRECTOR.WAVE_BUDGET_DIVISOR`          | 1       | 2        |
| `constants.DIRECTOR.WAVE_POINT_CAP`               | -1      | 5        |
| `constants.DIRECTOR.SECURED_WAVE_POINT_CAP`       | -1      | 1        |
| `constants.DIRECTOR.BOSS_HIVE_ENDS_WAVES`         | 0       | 1        |

With the first one on, the proposed preset values are `rules.enemyGrowthPerMission=0.5`
and `rules.<Difficulty>.baseEnemyCount` 0, 1, 2 and 3 for Simulation, Clone,
Standard and Ironman.

These cannot be changed without editing the game: which enemy types belong to
which threat tier, the cost of an original enemy type on its own (only the three
tier costs), the shape of the wave formula beyond the switches above,
`constants.ENGINE.*`, event costs
and rewards, the sector map's node mix, and the loot on a map.

Compare two result files on the same seeds, case by case:

```bash
npx tsx --tsconfig ./tsconfig.json src/harness/CompareReport.ts \
  --a before.json --b after.json --out compare.md
```

When the engine's seeds or maps have changed, the same seed is no longer the
same mission. Add `--unpaired` to compare rates per cell and mark differences
beyond sampling noise (about 95%, so some one cell in twenty is marked by
chance).

## 6. Several arms at once

`ArmRunner` measures a whole order of experiments on the same seeds in one
batch. An arms file names the sample and the arms; an arm's overrides are added
to those of all the arms before it, and it may carry the acceptance checks for
its step. The report compares each arm with the one before it, per cell with
sample sizes, and marks the checks met or not.

```bash
npx tsx --tsconfig ./tsconfig.json src/harness/ArmRunner.ts \
  --arms src/harness/arms/tuning-steps.json --shard 0/8 --out s0.json
npx tsx --tsconfig ./tsconfig.json src/harness/ArmRunner.ts \
  --arms src/harness/arms/tuning-steps.json --merge s*.json --out runs.json
npx tsx --tsconfig ./tsconfig.json src/harness/ArmRunner.ts \
  --arms src/harness/arms/tuning-steps.json --report runs.json --out arms.md
```

The sample is `seeds`, `bossSeeds`, `difficulties`, `stages`, `missions` and
`players`, with the sweep's defaults. An arm with a `commit` is left out of a
plain run; run it with `--arm <name>` from a bundle of that commit and merge it
with the rest.

A check names a metric (`win`, `winWithSurvivor`, `securedAll`,
`winAfterRescue`, `deadPerAttempt`, `deadAfterSecured`, `carrySeconds`,
`praetorians`, `praetorianBefore50s`, `aliveAt60`, `activeAtEnd`,
`survivorsPerVipLoss`, `vipDiedBeforeRescue`, `winAfterSecured`, `hiveKilled`,
`winHiveFirst`, `deadHiveFirst`), optionally `where`
(difficulty, stage, mission with `Boss` for the boss, player; the tactical
player if unsaid) and a bound on the change (`atLeast`, `atMost`, in points or
units, or a share with `relative`) or on the new `value`. Each group of checks
must hold, and one check in a group is enough. `carrySeconds` counts only items
both arms delivered.

`TargetReport --missions m.json --campaigns c.json --out t.md` holds a sweep and
a campaign run against the targets of section 1.1, cell by cell. The arms files
in `src/harness/arms/` hold the tuning plan's steps and their thresholds.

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

The fourth (`tuning-arms-b510c329/`) measures the tuning plan's steps. Arms ran
at `e9196d92` and at the commits they compare; the tuned result at `b510c329`.

| Step                 | Thresholds                                          |
| -------------------- | --------------------------------------------------- |
| Player rules         | missed by 0.8 points on Escort; kept for every type |
| VIP death timing     | met                                                 |
| VIP unexposed        | met                                                 |
| Extraction fire      | missed                                              |
| Carry speed -3       | met                                                 |
| Starting pressure    | missed (middle)                                     |
| Praetorian cost 5    | met                                                 |
| Wave budget          | missed                                              |
| Return relief        | met                                                 |
| Boss hive ends waves | met                                                 |

With carry speed, Praetorian cost, return relief and boss waves on (none of them
a default), the tactical player meets the opening targets except Simulation and
falls short from the middle stage on, most at the boss.

The fifth (`all-steps-b510c329/`, `round2-206bf257/`, `round2-958965c6/`) is the
second tuning round, December 28, 2026. None of it is a default.

| Step                                    | Result                                                              |
| --------------------------------------- | ------------------------------------------------------------------- |
| 1 starting pressure                     | kept                                                                |
| 2 smaller waves (divisor 2, cap 5)      | kept                                                                |
| 3 `player.holdCarriers`                 | rejected: Search 48% to 26%                                         |
| 4 `OBJECTIVE_COUNT_DEFAULT=2`           | kept: Search 48% to 74%                                             |
| 5 `SEARCH_PICKUPS_NEAR_EXTRACTION=1`    | kept on the pooled gap (59% closed); two late cells alone miss      |
| 6 `player.rushHive`                     | kept: boss 60% to 74%                                               |
| 7 turn length 13000/11500/10000/9000 ms | not kept: opening curve stays flat, though boss and casualties gain |
| 8 boss room walking limit               | not tried: its condition is not met                                 |
| 9 Simulation boss hive health           | not kept: 700, 600 and 500 all win 77-78%                           |
| 10 data disks and Escort                | not tried: Intel does not trail and Escort is within its margin     |

The accepted settings are the arm in `round2-clock-control-boss.json` under
`src/harness/arms/`. With them (64 seeds a regular cell, 128 bosses, 64 campaigns
a preset), Standard and Ironman are too easy from the middle stage on and finish
86% and 52% of campaigns, Simulation's boss is 5 points short, and late Search &
Recover still trails in Simulation, Clone and Standard.
