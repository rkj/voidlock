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
kind and reward. Mission attempts record outcome, elapsed simulation time, marine
deaths and enemy spawns, including retries. Converted rescue-beacon fights
carry their event marker. Campaign records also include the result, depth and
cause of defeat.

The mission sweep records first sighting of a living enemy in the squad's
visible cells. First casualty and full wipe times come from the engine's marine
death timestamps. The VIP is excluded from both timing measures.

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

Both runners accept repeated `--override key=number` and record the values in
their results. Both accept `--loadout mine=2,medkit=1`. In a campaign this sets
the initial inventory, after which the campaign spending policy applies.
An empty override list uses the shipped game rules. Historical arm files need
the revision that produced their original comparisons.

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

The harness accepts `introduction.breacher.elite=0` to disable the Elite
exception to its minimum rank. For the Signal Leech experiment, both arms
start with the same sentry loadout and the treatment sets its maximum alive
count to one.

The round-three candidate is the campaign default. The existing numerical override keys can still be used to compare it with other values. The following measurement switches default to zero:

| Key | Effect when enabled |
| --- | --- |
| `constants.MISSION_SCALING.SEARCH_PICKUPS_WITHIN_MAP_WIDTH` | Set to 1 to prefer Search pickups within the map width in steps from extraction. The default margin is two steps. |
| `constants.DIRECTOR.EVENT_AMBUSH_OPENING_REDUCTION` | Set to 2 to subtract two opening points from a rescue-beacon ambush. |
| `constants.DIRECTOR.OPENING_CONTACT_MIN_STEPS` | Set to N to prefer opening enemies and hives more than N steps from each deployment cell and out of sight. Falls back to the farthest eligible cells. |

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

## Round three balance refit

Fresh-sample seed root 424242. The tactical difficulty comparison uses paired seeds across presets. Campaign runs skip the prologue and retain the round-two spending policy. Each campaign player uses 64 seeds per preset. The refit measurements and the exact confirmation arms are archived under balance evidence round3-17310ed0.

These results describe sampled seeds with two legal automated players. Perfect-play winnability requires separate evidence.

**Recommendation.** Keep the complete refit as a measured candidate. The fresh sample clears the opening-gap and minimum type-rate checks, while Ironman’s boss is below band, Standard’s casualty measures are above band, and late Search trails in three presets. The override list records the settings the engine can evaluate.

### Candidate settings

Old fit at `e91a35af` → refit on the post-fix engine at `37d05ca9`. Confirmation uses `17310ed0`, whose engine, shared code and content match the refit.

| Preset | Base enemy count | Turn duration (ms) | Preferred boss route limit (cells) |
| --- | --- | --- | --- |
| Simulation | 1 → 1 | 11500 → 11500 | unlimited → 14 |
| Clone | 1 → 3 | 9000 → 9000 | 14 → 6 |
| Standard | 7 → 8 | 10000 → 10000 | 10 → 6 |
| Ironman | 9 → 9 | 10000 → 10000 | 14 → 14 |

The refit kept Simulation’s regular settings, raised Clone by two starting points and Standard by one, and kept Ironman’s regular settings. Boss-only fit scores were 57/64 Simulation, 50/64 Clone, 47/64 Standard and 37/64 Ironman. Ironman’s middle and opening tied at 88.1% in the fit, and the boss was just under 58%. These are candidate overrides for the engine agent. Keep the wave cap scoped to campaign presets to preserve the custom sliders. `player.rushHive=1` is a measurement policy and belongs in the harness.

- `item.artifact_heavy.speedBonus=-3`
- `constants.DIRECTOR.STARTING_POINTS_BY_MAP_WIDTH=1`
- `rules.enemyGrowthPerMission=0.5`
- `rules.Simulation.baseEnemyCount=1`
- `rules.Clone.baseEnemyCount=3`
- `rules.Standard.baseEnemyCount=8`
- `rules.Ironman.baseEnemyCount=9`
- `constants.DIRECTOR.DIFFICULTY_HARD=5`
- `constants.DIRECTOR.WAVE_BUDGET_DIVISOR=2`
- `constants.DIRECTOR.WAVE_POINT_CAP=5`
- `constants.DIRECTOR.SECURED_WAVE_POINT_CAP=1`
- `constants.DIRECTOR.BOSS_HIVE_ENDS_WAVES=1`
- `constants.MISSION_SCALING.OBJECTIVE_COUNT_DEFAULT=2`
- `constants.MISSION_SCALING.SEARCH_PICKUPS_NEAR_EXTRACTION=1`
- `rules.Simulation.turnDurationMs=11500`
- `rules.Simulation.bossRoomMaxSteps=14`
- `rules.Clone.turnDurationMs=9000`
- `rules.Clone.bossRoomMaxSteps=6`
- `rules.Standard.turnDurationMs=10000`
- `rules.Standard.bossRoomMaxSteps=6`
- `rules.Ironman.turnDurationMs=10000`
- `rules.Ironman.bossRoomMaxSteps=14`

### Fresh-seed tactical confirmation

Each regular stage pools five types with 128 seeds each (640 runs per stage and preset). Bosses use 256 seeds per preset. Casualties pool all wins, including wipe wins, and exclude VIP deaths. Completion uses 64 short campaigns per preset. Rates are percentages. Bold parentheses give the distance outside the target in percentage points, or marines for deaths per win.

| Preset | Opening | Middle | Late | Boss | Wins with deaths | Dead per win | Completion | Mission wins |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Simulation | 98.6 | 98.0 **(+1.0)** | 94.2 **(+0.2)** | 85.2 | 14.6 | 0.21 | 100.0 | 2079 |
| Clone | 98.6 **(+0.6)** | 93.9 **(+0.9)** | 86.4 | 86.3 **(+1.3)** | 23.4 | 0.35 | 85.9 **(+0.9)** | 2006 |
| Standard | 91.9 | 88.0 | 75.0 | 66.0 | 43.7 **(+1.7)** | 0.74 **(+0.09)** | 50.0 | 1800 |
| Ironman | 88.0 | 84.4 **(+2.4)** | 69.5 | 54.7 **(-3.3)** | 48.3 | 0.85 | 14.1 **(-0.9)** | 1688 |

Overall mission outcomes were 7573 won, 1130 lost, 1 timeout, 0 exception. On Standard, 54/1800 wins (3.0%) left every marine dead, and 54/1800 had zero marines extracted.

Simulation led Ironman by 10.6 points at opening (minimum 5). Win rates were non-increasing from opening through boss in every preset. The difficulty order reversed at boss.

Tied difficulty cells were Simulation and Clone at opening.

### Tactical type spread

Win percentages. Each type cell has 128 runs. Bold cells differ from their stage mean by over 10 points.

| Preset | Stage | Mean | Default | RecoverIntel | DestroyHive | ExtractArtifacts | EscortVIP |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Simulation | opening | 98.6 | 100.0 | 100.0 | 98.4 | 99.2 | 95.3 |
| Simulation | middle | 98.0 | 100.0 | 100.0 | 97.7 | 95.3 | 96.9 |
| Simulation | late | 94.2 | 99.2 | 99.2 | 92.2 | 86.7 | 93.8 |
| Clone | opening | 98.6 | 100.0 | 99.2 | 100.0 | 98.4 | 95.3 |
| Clone | middle | 93.9 | 100.0 | 98.4 | 94.5 | 85.9 | 90.6 |
| Clone | late | 86.4 | 92.2 | 83.6 | 85.2 | **75.0** | 96.1 |
| Standard | opening | 91.9 | 96.1 | 97.7 | 82.8 | 92.2 | 90.6 |
| Standard | middle | 88.0 | 93.8 | 84.4 | 83.6 | 84.4 | 93.8 |
| Standard | late | 75.0 | 82.8 | 73.4 | 71.9 | **61.7** | **85.2** |
| Ironman | opening | 88.0 | 94.5 | 89.8 | **76.6** | 89.8 | 89.1 |
| Ironman | middle | 84.4 | 90.6 | 84.4 | 77.3 | 80.5 | 89.1 |
| Ironman | late | 69.5 | 78.1 | **57.8** | 74.2 | **53.9** | **83.6** |

Every mission type cell reached at least 50%.

### Where the candidate misses

- Simulation middle reached 98.0% against 92–97%. Type rates ranged from 95.3% (ExtractArtifacts) to 100.0% (RecoverIntel).
- Simulation late reached 94.2% against 87–94%. Type rates ranged from 86.7% (ExtractArtifacts) to 99.2% (RecoverIntel).
- Clone opening reached 98.6% against 93–98%. Type rates ranged from 95.3% (EscortVIP) to 100.0% (DestroyHive).
- Clone middle reached 93.9% against 87–93%. Type rates ranged from 85.9% (ExtractArtifacts) to 100.0% (Default).
- Clone boss reached 86.3% against 75–85%. 6 of 35 failures never damaged the hive.
- Clone campaign completion reached 85.9% against 70–85%. 63/64 reached a boss and 55 finished the campaign.
- Standard missed a casualty band. Its 1800 wins included 787 with a death, of which 357 lost at least two marines.
- Ironman middle reached 84.4% against 74–82%. Type rates ranged from 77.3% (DestroyHive) to 90.6% (Default).
- Ironman boss reached 54.7% against 58–68%. 57 of 116 failures never damaged the hive.
- Ironman campaign completion reached 14.1% against 15–30%. 12/64 reached a boss and 9 finished the campaign.

### Search losses

Losses include timeouts and exceptions. The pickup counts show how many distinct artifacts ever left the floor. Delivery counts show whether at least one made it out. A squad wipe is counted separately.

| Preset | Stage | Points below mean | Losses | 0 pickups | 1 pickup | 2+ pickups | Any delivery | Wiped |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Clone | late | 11.4 | 32 | 0 | 22 | 10 | 18 | 14 |
| Standard | late | 13.3 | 49 | 6 | 27 | 16 | 24 | 25 |
| Ironman | late | 15.6 | 59 | 6 | 38 | 15 | 29 | 28 |

Across these cells, 87/140 failed squads picked up exactly one artifact and 67/140 failed squads were wiped.

**Recommendation.** Test a preferred Search pickup distance of map width in traversable steps, down from map width plus two. Keep two artifacts and the existing fallback. The first checks are whether more squads reach both artifacts and whether fewer squads die during recovery.

### Boss loss breakdown

| Preset | Failed runs | Hive never damaged | Hive damaged, survived | Hive killed |
| --- | --- | --- | --- | --- |
| Simulation | 38 | 12 | 21 | 5 |
| Clone | 35 | 6 | 23 | 6 |
| Standard | 87 | 9 | 54 | 24 |
| Ironman | 116 | 57 | 42 | 17 |

### Paired tactical difficulty differences

The values are percentage-point differences with 95% seed-bootstrap intervals, stratified by mission type. Repeated seeds stay paired across the two presets within each comparison. Negative values mean the harder preset won less often.

| Stage | Clone − Simulation | Standard − Clone | Ironman − Standard |
| --- | --- | --- | --- |
| opening | +0.0 [-1.2, +1.2] | -6.7 [-8.9, -4.7] | -3.9 [-6.9, -0.9] |
| middle | -4.1 [-5.9, -2.0] | -5.9 [-9.1, -3.0] | -3.6 [-7.2, +0.0] |
| late | -7.8 [-10.9, -4.7] | -11.4 [-15.3, -7.3] | -5.5 [-10.0, -0.9] |
| boss | +1.2 [-5.1, +7.0] | -20.3 [-27.0, -13.7] | -11.3 [-19.1, -3.5] |

### Tactical campaign checkpoints

Each preset starts 64 short campaigns at its own economy. Cash change includes shopping and node payouts. A recruit costs 100 credits. Median casualty-win rewards cover one recruit across presets, while Standard loses an average of 27.7 credits per pre-boss node after shopping and reaches the boss with four fit marines in 38 of 64 starts.

| Preset | Completed | Reached boss | Boss with 4 fit | Median depth | Mean pre-boss node cash change (nodes) | Median costly-win payout (wins) | Defeat causes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Simulation | 64/64 | 64 | 64 | 6.0 | +69.7 (389) | 197.5 (42) | — |
| Clone | 55/64 | 63 | 60 | 6.0 | -2.7 (389) | 185 (60) | bankrupt 1, boss lost 8 |
| Standard | 32/64 | 55 | 38 | 6.0 | -27.7 (378) | 175 (108) | bankrupt 9, boss lost 23 |
| Ironman | 9/64 | 12 | 10 | 2.0 | +5.9 (226) | 175 (81) | ironman loss 55 |

### No-orders campaign missions

The autonomous player starts each mission, while the campaign harness still chooses nodes and spends. Rows cover the mission types the node policy encountered. The denominator is mission attempts, including retries on Simulation. Times are simulated seconds.

| Preset | Mission | Won / attempts | Median win time | Median attempt time | Timeouts | Exceptions |
| --- | --- | --- | --- | --- | --- | --- |
| Simulation | Boss | 64/88 (72.7%) | 94.6 | 99.4 | 0 | 0 |
| Simulation | Default | 61/61 (100.0%) | 45.1 | 45.1 | 0 | 0 |
| Simulation | DestroyHive | 63/68 (92.6%) | 52.2 | 55.4 | 0 | 0 |
| Simulation | EscortVIP | 69/104 (66.3%) | 41.8 | 46.5 | 0 | 0 |
| Simulation | ExtractArtifacts | 58/62 (93.5%) | 48.6 | 49.5 | 0 | 0 |
| Simulation | RecoverIntel | 59/60 (98.3%) | 53.5 | 54.3 | 0 | 0 |
| Clone | Boss | 40/63 (63.5%) | 95.2 | 85.5 | 1 | 0 |
| Clone | Default | 55/61 (90.2%) | 47.0 | 49.3 | 0 | 0 |
| Clone | DestroyHive | 50/61 (82.0%) | 55.1 | 59.4 | 0 | 0 |
| Clone | EscortVIP | 41/69 (59.4%) | 37.4 | 40.4 | 0 | 0 |
| Clone | ExtractArtifacts | 46/57 (80.7%) | 50.2 | 57.6 | 0 | 0 |
| Clone | RecoverIntel | 48/59 (81.4%) | 55.5 | 56.6 | 0 | 0 |
| Standard | Boss | 6/19 (31.6%) | 75.2 | 37.2 | 0 | 0 |
| Standard | Default | 21/48 (43.8%) | 50.9 | 48.7 | 0 | 0 |
| Standard | DestroyHive | 15/40 (37.5%) | 56.4 | 34.9 | 0 | 0 |
| Standard | EscortVIP | 17/50 (34.0%) | 38.6 | 34.8 | 0 | 0 |
| Standard | ExtractArtifacts | 14/40 (35.0%) | 46.9 | 41.2 | 0 | 0 |
| Standard | RecoverIntel | 16/39 (41.0%) | 50.8 | 44.4 | 0 | 0 |
| Ironman | Boss | 0/1 (0.0%) | — | 21.5 | 0 | 0 |
| Ironman | Default | 13/25 (52.0%) | 46.8 | 45.0 | 0 | 0 |
| Ironman | DestroyHive | 12/21 (57.1%) | 52.6 | 40.4 | 0 | 0 |
| Ironman | EscortVIP | 13/28 (46.4%) | 43.7 | 40.2 | 0 | 0 |
| Ironman | ExtractArtifacts | 5/18 (27.8%) | 59.7 | 43.6 | 0 | 0 |
| Ironman | RecoverIntel | 7/21 (33.3%) | 46.5 | 46.5 | 0 | 0 |
| All presets | Boss | 110/171 (64.3%) | 92.3 | 91.0 | 1 | 0 |
| All presets | Default | 150/195 (76.9%) | 47.4 | 46.9 | 0 | 0 |
| All presets | DestroyHive | 140/190 (73.7%) | 54.4 | 53.6 | 0 | 0 |
| All presets | EscortVIP | 140/251 (55.8%) | 40.4 | 42.0 | 0 | 0 |
| All presets | ExtractArtifacts | 123/177 (69.5%) | 49.2 | 49.4 | 0 | 0 |
| All presets | RecoverIntel | 130/179 (72.6%) | 53.3 | 51.2 | 0 | 0 |

### No-orders regression sweep

Overall, no-orders wins moved from 1799/2176 (82.7%) under the round-two settings to 1312/2176 (60.3%) under the refit. The largest regular-stage losses were in Standard and Ironman.

Both arms used the same seeds and engine. The 95% intervals bootstrap paired seeds within mission type for each displayed comparison.

| Preset | Stage | Kept wins | Refit wins | Change in points [95% interval] |
| --- | --- | --- | --- | --- |
| Simulation | opening | 153/160 | 156/160 | +1.9 [-1.2, +5.0] |
| Simulation | middle | 147/160 | 145/160 | -1.2 [-7.5, +4.4] |
| Simulation | late | 127/160 | 140/160 | +8.1 [+0.6, +15.6] |
| Simulation | boss | 42/64 | 43/64 | +1.6 [-15.6, +18.8] |
| Clone | opening | 152/160 | 142/160 | -6.2 [-11.2, -1.2] |
| Clone | middle | 148/160 | 132/160 | -10.0 [-16.2, -3.8] |
| Clone | late | 128/160 | 102/160 | -16.2 [-25.0, -7.5] |
| Clone | boss | 32/64 | 47/64 | +23.4 [+7.8, +40.6] |
| Standard | opening | 151/160 | 84/160 | -41.9 [-49.4, -34.4] |
| Standard | middle | 138/160 | 66/160 | -45.0 [-53.8, -36.9] |
| Standard | late | 124/160 | 57/160 | -41.9 [-50.6, -32.5] |
| Standard | boss | 32/64 | 28/64 | -6.2 [-23.4, +10.9] |
| Ironman | opening | 149/160 | 63/160 | -53.8 [-61.9, -45.6] |
| Ironman | middle | 136/160 | 42/160 | -58.8 [-66.2, -50.6] |
| Ironman | late | 107/160 | 49/160 | -36.2 [-45.6, -26.9] |
| Ironman | boss | 33/64 | 16/64 | -26.6 [-42.2, -10.9] |

### Custom mission defaults

The custom setup default wins 39/64 (60.9%) with the tactical player. Wave Growth 1 is the strongest adverse default isolated here. In the Director, lowering growth by 0.5 subtracts half a point per elapsed wave from the budget, with final rounding down. Changing it to 0.5 yields 55/64 wins and to 0 yields 64/64. Base Wave Size 3 also contributes. Raising the map from 10 to 12 makes the mission substantially harder, while 8 helps. The wave divisor and cap were tested together as one arm and produced the same results as Wave Growth 0.5 on these seeds. In the default arm, 22 of 25 losses were full squad wipes and the median loss took 68.6 seconds.

The custom arm was run separately with the engine used for confirmation. Its worker bundle matches a rebuild of CustomMissions.ts with the Node build flag. It uses the default squad, one medkit, two grenades, a 10×10 Dense Ship, two objectives, and harness deployment and orders. The objective override left the default mission at two objectives.

| Arm | Tactical wins | Median win time (s) | Median loss time (s) |
| --- | --- | --- | --- |
| defaults | 39/64 (60.9%) | 59.8 | 68.6 |
| base wave size 1 | 55/64 (85.9%) | 69.7 | 73.7 |
| base wave size 2 | 48/64 (75.0%) | 65.8 | 73.8 |
| map 12 | 15/64 (23.4%) | 71.3 | 71.2 |
| map 8 | 51/64 (79.7%) | 48.8 | 55.4 |
| one objective fewer | 39/64 (60.9%) | 59.8 | 68.6 |
| turn 13 s | 53/64 (82.8%) | 70.4 | 71.3 |
| wave growth 0 | 64/64 (100.0%) | 73.1 | — |
| wave growth 0.5 | 55/64 (85.9%) | 71.3 | 83.4 |
| waves halved, at most 5 points | 55/64 (85.9%) | 71.3 | 83.4 |

### Playtest run 5 difficulty checks

The engine verification head is `1a360a3d`. Its escort end fix changed 2 of the engine team’s 580 cases, both shorter escort losses, with the total wins and losses unchanged. This report retains the planned confirmation at `17310ed0`, based on the engine in `1517ad90`.

**Simulation Asset Procurement.** This is Search & Recover. The four-marine sweep won opening 127/128, middle 122/128, late 111/128. Of 58 full-squad tactical Procurement nodes actually played in Simulation campaigns, 1 had a failed attempt and 1 had consecutive failures on that node. The harness uses its standard loadout and buys consumables, so these observations cover the standard squad kit. The reported armoured-recruit loadout remains a separate condition. **Recommendation.** Test the Search pickup distance reduction above to lower the time spent reaching both artifacts.

**Standard immediate hive contact and fast boss wipes.** In regular Destroy Hive, 229/384 had contact by 15 seconds, and at least 14/384 had lost three marines by 12 seconds, counting only battles that had ended by then. The four-marine boss sweep recorded 16/256 wipes by 23.6 seconds, including 16 where the hive was already visible by 15 seconds. This shows early wipe risk even with four marines. The playtest used a three-marine deployment.

**Recommendation.** For regular Standard hive missions, test one less starting point. In the fitting pass the base count 8 arm had 8/96 hive wipes by 23.6 seconds, versus 2/96 at count 7. That also made regular Standard too easy overall, so a change scoped to immediate opening pressure merits its own test. On the boss, widening the preferred route limit from 6 to 10 cut first sightings by 15 seconds from 57/64 to 38/64, while boss wins fell from 47/64 to 37/64 and the number of early wipes stayed at two. This is evidence for later contact and a reason to keep checking early damage separately from arrival time.

Hive contact means first sighting by a soldier. Wipes include wins with all four marines dead. On these bosses the last death ends the battle, so the end clock gives the wipe time. All timing columns report simulated seconds, and each difficulty has 256 runs. The last column uses the playtest’s 23.6-second cutoff.

| Difficulty | Hive seen by 15 s | Runs with a casualty | First casualty upper bounds P10 / P50 / P90 | Casualty confirmed by 15 s, at least | Wipes | Time to wipe P10 / P50 / P90 | Wipes by 23.6 s |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Simulation | 131/256 (51.2%) | 123 | 84.3 / 121.5 / 158.4 | 0 | 44 | 77.1 / 107.8 / 147.9 | 0 |
| Clone | 217/256 (84.8%) | 137 | 68.0 / 103.2 / 168.8 | 0 | 36 | 52.8 / 79.3 / 120.0 | 0 |
| Standard | 215/256 (84.0%) | 198 | 31.8 / 94.9 / 152.2 | 5 | 91 | 19.6 / 65.7 / 121.2 | 16 |
| Ironman | 106/256 (41.4%) | 213 | 50.6 / 95.5 / 146.9 | 1 | 118 | 32.9 / 75.6 / 121.7 | 6 |

The traces record terminal marine counts and hive sightings. The first death timestamp was outside the recorded data. The fourth column uses each casualty run’s end time as an upper bound on its first death, and the fifth counts runs already ended with a casualty by 15 seconds. The actual first-casualty distribution needs the marine death timestamps.

**Rescue-beacon ambush.** The tactical campaign policy triggered 17 ambushes and observed 5 terminal squad wipes after entry. A Destroy Hive attempt can count as a win after the squad is wiped if its objectives are complete. Ambushes turn the same event node into a Destroy Hive fight. The samples use the harness’s node and choice policy. **Recommendation.** Try an ambush-only reduction of two opening enemy points to soften the surprise contact, preserving the normal Hive budget and the event risk. This value is untested.

| Player | Preset | Ambush events | Played converted node | Won converted node | Wiped on converted node |
| --- | --- | --- | --- | --- | --- |
| tactical | Simulation | 5 | 5 | 5 | 1 |
| tactical | Clone | 5 | 5 | 3 | 2 |
| tactical | Standard | 5 | 5 | 5 | 1 |
| tactical | Ironman | 2 | 2 | 1 | 1 |
| autonomous | Simulation | 5 | 5 | 5 | 0 |
| autonomous | Clone | 5 | 5 | 4 | 2 |
| autonomous | Standard | 4 | 4 | 0 | 4 |
| autonomous | Ironman | 1 | 1 | 0 | 1 |

**Default custom missions.** The tactical player won 39/64, compared with 3/6 for the new player in run 5. Short losses were common in the harness as well, with a 68.6-second median and 22 full wipes. **Recommendation.** Try Wave Growth 0.5 in place of 1. On the same seeds it raised wins to 55/64.

### Diagnostic replays

These preserve the original measured outcomes. Each recurrent tactical wipe cell contributes its earliest full wipe within 45 seconds, replayed with the convoy rules. The timeout originally played without orders was replayed with tactical orders.

| Arm | Preset | Mission stage | Seed | Alternate policy | Replay result | Replay seconds |
| --- | --- | --- | --- | --- | --- | --- |
| round3-confirm | Clone | boss | 1949746566 | tactical convoy rules | Lost | 67.7 |
| round3-auto-kept | Standard | boss | 2565877521 | tactical orders | Won | 184.8 |

Of 26 selected early-wipe seeds, 9 were won with the alternate rules. These selected replays measure recoverability of individual attempts.

### Verification

On the confirmation commit, Node 24.22.1 passed lint with zero errors and 110 ESLint warnings. All 59 harness tests passed across nine files. The campaign node ID fix (voidlock-7m52d, a10a5b16) and reproducibility timeout adjustment (voidlock-x0tzm, da66bc6a) are closed.
