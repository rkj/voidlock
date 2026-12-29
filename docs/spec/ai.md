# AI & Game Logic

## 1. Enemy AI Behavior

**1.1 Autonomous Roaming:**

- Enemies roam the ship autonomously when no soldiers are detected.
- **Prioritization:** Prioritize room centers and undiscovered floor cells.
- **Movement:** Roaming enemies move at 50% of their maximum speed.

**1.2 Engagement:**

- **Aggro:** Switch to Attack state immediately upon Line of Sight (LOS) of a soldier.
- **Melee Archetypes:** Pathfind directly to the target's current position to engage.
- **Ranged Archetypes (Spitters):** Maintain distance at maximum weapon range; retreat if a soldier closes to within 3 tiles.

## 2. Soldier AI (Automated Response)

**2.0 Plan Commitment (ADR 0056):**

Units operate on committed plans, not per-tick decisions. A plan is a behavior + goal + path that the unit follows to completion.

- **Commitment:** Once a unit commits to a plan (e.g., "explore cell X" or "retreat to cell Y"), it follows the full pathfound route without re-evaluating on each intermediate cell.
- **Re-evaluation Triggers:** Plans are only reconsidered when a material world-state change occurs:
  - New enemy enters line of sight
  - All visible enemies die. An alien that only drops out of sight does not cancel a walk: the walk itself can take it out of view, and turning back would bring it in again for ever
  - Unit HP drops below critical threshold (25%)
  - New area revealed (door opened, room entered)
  - Objective state changes (picked up by ally, new one discovered)
  - Unit reaches its plan goal (natural completion)
  - Path becomes blocked, or a door has to be waited for. With no alien in sight, a walk to or from one is not dropped for a door that will open
  - Manual player command issued
- **Priority Interrupts:** A higher-priority behavior (Safety > Medkit > Interaction > Carry Group > Wounded > Combat > Objective > Exploration) can always interrupt a lower-priority plan. A same-or-lower priority behavior cannot override an active plan until the commitment expires or a re-evaluation trigger fires.
- **Anti-Backtracking:** A unit MUST NOT select a goal that would require revisiting its recent path (last 4-6 cells), unless it is a transitory cell on an A\*-planned route to a distant goal, or the unit is cornered with no forward options.
- **Backing Away:** Ranged soldiers step back from aliens that close within 2 cells, and the Medic and Scout (retreat profile) from aliens within 80% of weapon range. A soldier does this once per alien: the back-off ends when the alien is out of sight or the soldier sets off on something else, and afterwards only contact (1 cell) makes them step back from it again. Without this a soldier backs off, loses sight, walks on and backs off again for ever.

- **Caught Alone:** A soldier with no squadmate within 5 cells who has an alien in sight runs to the nearest squadmate, holding fire. They do this once per alien, and finish the run even if the alien drops out of sight. Without the once a soldier loses sight, walks back, sees it and runs again for ever.

**2.0.1 Carrying Artifacts Out (Search & Recover):**

- Once an Artifact is in hand, autonomous soldiers stay together. The slowest carrier sets the pace; everyone else keeps within 3 cells of them, fights what comes near and does not leave for other loot.
- While an Artifact is still on the floor, that carrier walks to it if it is in sight (or explores for it), and a free soldier beside them picks it up.
- Once every Artifact is held, or nobody has free hands, the group walks to extraction, fighting by each soldier's engagement policy.
- Manual orders override all of this.

**2.0.2 Giving Out Objectives:**

- Each objective goes to the free soldier who would reach it soonest at their own speed. For an Artifact the carry to extraction counts too, which favours faster carriers.
- The Heavy does not take an Artifact while a lighter soldier has free hands.
- A soldier carrying an Artifact, and the slowest soldier of the squad, are sent for a Data Disk only when nobody better is available. If one of them is already walking there and a faster soldier stands idle and would arrive sooner, the faster soldier takes it over.

**2.0.3 Badly Wounded Soldiers:**

A soldier under 25% HP who is acting on their own does not go on alone.

- **Fall Back:** They walk to the nearest living squadmate and stay within 2 cells of them (a moving squadmate may be one cell further ahead), shooting on the way. They explore, pursue objectives and pick up distant items no more. Keeping to an Artifact carrier (2.0.1) comes first.
- **Flee Once:** A visible threat sends them a few cells away once per alien, holding fire while they get there, as in **Backing Away**; afterwards only contact (1 cell) moves them again.
- **Nobody Fit:** When every soldier left is badly wounded, the least hurt one carries on and the others fall back to them.
- **Medkit:** With a medkit left in the squad's supplies, they use it on themselves once any retreat is over and no alien is within 1 cell. A soldier holding where they were put does the same, since healing moves nobody; one walking or working on a player's order does not. Only as many soldiers set about it as there are medkits. The tutorial leaves its medkit to the player.
- **Alone:** With no squadmate left on the map, they walk to extraction and leave: a soldier who extracts survives a lost mission. They fight on the way by their engagement policy (see [commands.md](commands.md)).
- The Heavy does not wait for a soldier who is falling back to take an Artifact.
- Manual orders override all of this. The prologue's single soldier follows the script instead.

**2.1 Engagement Policies:**

Fire held while getting away (**Flee Once**, or running to the nearest squadmate when caught alone) is the AI's own choice, not a policy the player set. When it ends, or when a player's order ends it, the soldier is back on the policy they had before: the AI never turns IGNORE or AVOID into ENGAGE.

- **ENGAGE (Default):**
  - **Behavior:** Unit stops current movement/task to engage visible hostiles.
  - **Priority:** Neutralize threats before resuming orders.
- **IGNORE:**
  - **Behavior:** Unit continues its primary order (Explore, Move, Pickup) without stopping.
  - **Hold Fire:** The unit does not fire, except when locked in melee or under `OVERWATCH_POINT` (see [commands.md](commands.md)).
- **AVOID (Tactical Kiting):**
  - **Behavior:** If a unit has no active orders and detects a threat, it retreats to maintain distance.
  - **Retreat Planning:** The unit MUST pathfind to a retreat waypoint (a discovered cell >= N tiles from all visible threats), not hop cell-by-cell. The full retreat path is committed and followed without per-cell re-evaluation.
  - **LOS Constraint:** The unit MUST prioritize retreat waypoints that maintain Line of Sight with the enemy (e.g., backing down a corridor). It MUST NOT hide in already explored rooms unless cornered.
  - **VIP Exception:** VIP units ignore LOS constraints and flee directly toward the extraction zone or the nearest safe room.

**2.2 Shoot or Run Model:**

- **Armed Soldiers:** If an enemy is in LOS, the soldier will automatically shoot at the highest-priority target.
- **Unarmed/VIP Units:** If an enemy is in LOS, the unit will automatically move away from the threat toward the nearest "safe" discovered cell.

**2.3 Idle Behavior:**

- If no manual orders are queued, the soldier continues their last assigned task (e.g., MOVE, EXPLORE).
- If completely idle (no task), they will automatically engage any visible targets.

**2.4 Autonomous Exploration:**

- If no threats are present and no manual commands are queued, units prioritize exploring undiscovered rooms.
- **Path Commitment:** When an exploration target is selected, the unit pathfinds the full route and follows it. It does not re-evaluate on each intermediate cell. Re-evaluation occurs only when the target cell is discovered (by another unit or LOS expansion en route), or a higher-priority trigger fires.
- **Objective Acquisition:** Units will automatically move to and pick up visible Loot or Objectives.
- **State Restoration:** Resume previous task (e.g., EXPLORE) automatically after picking up an item.

## 3. The Director (Scaling & Difficulty)

The Director manages the threat level and spends "Points" to spawn enemies.

**3.1 Difficulty Knobs:**

- **Starting Points:** The initial point budget for pre-spawning (0 to 50).
- **Point Growth Rate:** The number of points added to the budget for every 10% threat increment (Default: 1.0).
- **Threat Growth Rate:** The speed at which the 0-100% meter fills (Default: 1.0% per second).

**3.2 Spawning Logic:**

- **Pre-spawning (Mission Start):**
  - The Director spends the `Starting Points` budget once.
  - A campaign mission opens with `floor(baseEnemyCount + enemyGrowthPerMission * clamp(mapWidth - 6, 0, 6))` points, including at rank 0. The campaign growth default is 0.5. An explicitly supplied budget takes precedence. Orientation and the introductory mission use scripted openings.
  - **Placement:** Enemies are placed randomly in **Rooms** only.
  - **Safety:** The opening point budget uses rooms outside the deployment quadrants. Initial threat waves use vents. An optional opening-contact distance also filters these positions and hive positions by traversable steps and line of sight from all deployment cells. If the map cannot meet both conditions, the farthest eligible positions are used.
  - **Event ambush:** An optional reduction applies only to the opening budget of a fight triggered by an event. The event chance and the hive's health use their normal rules.
- **Active Spawning:**
  - Triggered at every 10% threat increment boundary (10%, 20%... 90%).
  - **Formula:** `WaveBudget = ceil(floor(CurrentThreat/10 * PointGrowthRate) / WAVE_BUDGET_DIVISOR)`, at most `WAVE_POINT_CAP`. Campaign defaults are divisor 2 and a cap of 5 points.
  - **Custom missions:** Base Wave Size and Wave Growth shape the waves of a mission with no campaign behind it: wave n offers `max(0, floor(n * PointGrowthRate + (BaseWaveSize - 3) + (WaveGrowth - 1) * (n - 1)))` points at the default threat rate. These waves use the custom controls and the five-enemy burst limit.
  - **Return relief:** While every objective is complete, carried by a living soldier or escorting a living rescued VIP, a wave offers at most `SECURED_WAVE_POINT_CAP` point in campaign missions by default. It is judged wave by wave, and withheld points are not saved up.
  - **Boss hive:** Campaign reinforcements stop once the boss hive is destroyed.
  - **Wave Cap (Burst Prevention):**
    - Regardless of the `WaveBudget`, the number of enemies spawned in a single wave **MUST NOT** exceed **5** (configurable constant).
    - If `WaveBudget` allows for more, the excess points are discarded or carried over (depending on difficulty tuning), but the wave size is clamped.
  - **Placement:** Enemies MUST spawn at valid **Vents** (SpawnPoints).
- **Tier Locking:**
  - **Threat < 30%:** Only 1pt enemies (Xeno-Mites) allowed.
  - **Threat 30-60%:** Up to 3pt enemies (Drones, Spitters) allowed.
  - **Threat > 60%:** All archetypes allowed.
