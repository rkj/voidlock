# Enemy Specifications

## 1. Enemy Archetypes

The values below are the ones in `EnemyArchetypeLibrary` (`src/content/libraries.ts`), which is the source of truth.

**Cost** is what the Director pays for the enemy out of its wave budget. It is also the enemy's `difficulty`: killing one of difficulty 2 earns the elite scrap reward, and of 3 or more the boss reward.

### 1.1 Spawned by the Director

| Type             | Cost | HP  | Speed | Damage | Interval (ms) | Accuracy | Range | AI     | From threat |
| :--------------- | :--- | :-- | :---- | :----- | :------------ | :------- | :---- | :----- | :---------- |
| Xeno-Mite        | 1    | 50  | 30    | 15     | 400           | 50       | 1     | Melee  | 0           |
| Warrior-Drone    | 2    | 100 | 24    | 35     | 800           | 75       | 1     | Melee  | 30          |
| Spitter-Acid     | 2    | 120 | 28    | 30     | 1200          | 90       | 6     | Ranged | 30          |
| Praetorian-Guard | 3    | 600 | 18    | 80     | 1500          | 85       | 1     | Melee  | 30          |
| Swarm Melee      | 1    | 50  | 30    | 15     | 800           | 50       | 1     | Melee  | 60          |

### 1.2 Newer enemies

These join the Director's draw only when they are listed in `DIRECTOR_EXPANSION_ROSTER`, which currently contains the Lurker, Acid Marksman, Breacher and Signal Leech. Listed, they share the wave budget with the types above: nothing is added on top of it. Each has a first campaign rank (zero-based), a first threat level and a cap on how many may be alive (`EnemyIntroductionRules`). None of them appears in the prologue. The Lurker requires rank 2, the Acid Marksman rank 3, and the Breacher and Signal Leech rank 5, including on Elite nodes. Only the Signal Leech requires a sentry. Custom missions default to Sector 1 (rank 0), below all four introduction thresholds, and can choose Sector 1 to Sector 7 via the Campaign depth slider to unlock the corresponding enemies without changing wave budgets, opening points, or map size.

| Type          | Cost | HP | Speed | Damage | Interval (ms) | Accuracy | Range | From rank | From threat | Max alive |
| :------------ | :--- | :- | :---- | :----- | :------------ | :------- | :---- | :-------- | :---------- | :-------- |
| Lurker        | 3    | 70 | 36    | 25     | 900           | 75       | 1     | 2         | 30          | 1         |
| Acid Marksman | 3    | 90 | 20    | 45     | 2200          | 85       | 8     | 3         | 40          | 1         |
| Brood Tender  | 3    | 80 | 25    | 10     | 1200          | 60       | 3     | 4         | 50          | 1         |
| Breacher      | 4    | 220 | 20   | 40     | 1400          | 80       | 1     | 5         | 60        | 1         |
| Signal Leech  | 2    | 65  | 34    | 12     | 700           | 70       | 2     | 5         | 60          | 1         |

The Breacher follows the same rank floor at Elite nodes. The Signal Leech comes only when the squad set out with a sentry, and its hits take 35 off a sentry instead of 12. The Brood Tender stays out of the shipped roster.

### 1.3 Placed by missions, or not spawned

| Type        | HP                  | Speed | Damage | Interval (ms) | Accuracy | Range | Use                                                              |
| :---------- | :------------------ | :---- | :----- | :------------ | :------- | :---- | :--------------------------------------------------------------- |
| Hive        | 500 Elite, 700 Boss | 0     | 0      | -             | -        | 0     | Mission target. HP and difficulty (15, 20) come from the mission. |
| Tutorial    | 20                  | 20    | 5      | 1000          | 30       | 1     | The one enemy of the prologue.                                   |
| Boss        | 800                 | 20    | 60     | 1000          | 80       | 1     | Defined, not spawned.                                            |
| Alien Scout | 60                  | 32    | 10     | 500           | 70       | 4     | Defined ranged type, not spawned.                                |
| Grunt       | 80                  | 20    | 15     | 800           | 60       | 5     | Defined ranged type, not spawned.                                |
| Melee       | 75                  | 26    | 20     | 600           | 65       | 1     | Defined melee type, not spawned.                                 |

## 2. Properties & Logic

**2.1 Core Stats:**

- `hp`: Total health. If reduced to 0, the enemy is destroyed.
- `speed`: Determines movement rate. Uses the same formula as soldiers: `Speed / 30` tiles per second.
- `damage`: The amount of health deducted from a soldier upon a successful hit.
- `interval`: Time between attacks before speed is applied. The engine uses `interval * 30 / speed`, so a fast enemy attacks more often than its listed interval and a slow one less often.
- `accuracy`: The base hit chance at effective range. Applied to both Melee and Ranged.
- `range`: The effective range ($R$) used in the Hit Chance formula. An enemy can attack up to half a tile beyond it.

**2.2 Movement & Roaming:**

- Enemies roam autonomously when no targets are in Line of Sight (LOS).
- Active spawns during a mission emerge from the map's spawn points (vents).
- An enemy standing in either cell of a door opens it, unless it is locked.
- Only the Breacher destroys doors (4.4). A destroyed door is an open passage for the rest of the mission: it cannot be closed or locked, and sight, fire and paths go through it.

**2.3 Combat Logic:**

- **Aggro:** A soldier in line of sight is noticed within 10 tiles (melee) or 12 (ranged), and the enemy keeps to that target for at least a second.
- **Pathfinding:** Melee enemies path directly to their target.
- **Kiting (Spitters):** Ranged enemies hold at one tile inside their range and back away from a soldier closer than 3. A cornered one stands and fights.
- **Targets:** An enemy attacks a soldier sharing its cell first, then the first one in range that it has a line of fire to.

## 3. Director

- A wave spawns every 10 s, which also raises the threat by 10.
- The wave budget equals the turn number (1 point at threat 10, 2 at 20, and so on), and a wave holds at most 5 enemies. The balance switches that change the budget are listed in ai.md, section 3.
- Each spawn is drawn at random from the types that the threat level allows and the remaining budget affords. Below threat 30 only Mites spawn.

## 4. Behaviour of the newer enemies

All of their state is on the enemy itself, so it travels with snapshots to the client and into replays.

### 4.1 Lurker (`enemy.ambush`)

- **Lying in wait:** It picks a cell one step back from a shut door, on the side it can reach without opening that door, or failing that a corner: one of the three nearest, chosen by the engine PRNG. Two Lurkers never pick the same cell. A waiting Lurker does not open doors.
- It waits up to 8 s, then moves to another cell.
- **Springing:** A soldier in line of sight within 4 tiles starts a pursuit, which lasts at least 2 s.
- **Giving up:** After that, when the target is farther than 7 tiles or has been out of sight for 2 s, it returns to its ambush cell, or to another if that one is taken.
- **Counters:** Advance under overwatch, look through a door from range before entering, and stay together.

### 4.2 Acid Marksman (`enemy.aim`, `enemy.marksman`)

- **Aim:** It shows where it is aiming for 1.2 s before every shot (`enemy.aim`: target, start and completion time). It starts when its weapon is within 1.2 s of ready, so the interval between shots stays the listed one. It fires only at the end of an aim.
- **Target:** One of the soldiers within range that it has a line of fire to, chosen by the engine PRNG.
- **Cancel:** The shot is lost if the target breaks line of fire or leaves its range.
- **Firing position:** When a soldier comes within 3 tiles, or it has had no shot for 2 s, it moves to the closest cell with a line of fire that is at least 4 tiles from every soldier in sight. It never aims or fires on the way. With nowhere to go it stands and fights.
- **Counters:** Break line of fire with a corner or a door, move while it aims, or rush it.

### 4.3 Brood Tender (`enemy.healChannel`, `enemy.healReadyAt`)

- **Patient:** The living alien within 6 tiles that has lost the most health, and at least 30 of it. Never itself, a Hive or another Tender. Ties go to the engine PRNG.
- **Heal:** It moves within 2 tiles with line of sight, then channels for 2 s (`enemy.healChannel`: target, start and completion time) to restore 30 HP, then cannot heal again for 8 s. It does not attack or move while channelling.
- **Interrupt:** Any damage to the Tender ends the channel with nothing restored; it has to start again. So does losing the patient: dead, out of sight or out of reach.
- **Otherwise:** It attacks a soldier within range, and failing that follows the nearest alien that fights. With none left it goes after soldiers itself.
- **Counters:** Kill it first, keep shooting it, or split the aliens with doors.

### 4.4 Breacher (`enemy.breach`, `enemy.breacher`)

- **Hunting:** From the moment it spawns it heads for the living soldier who is nearest to walk to, seen or not, through shut and locked doors. It keeps that soldier for 1 s, as other aliens keep their target, then picks again; ties go to the engine PRNG.
- **Breaking:** A shut or locked door in its way is not opened. It winds up for 2 s in front of it (`enemy.breach`: door, start and completion time), then the door is destroyed. It does not move or attack during the windup, and damage does not stop it.
- **Recovery:** For 12 s after a breach it opens unlocked doors like other aliens, goes round locked ones if it can, and waits at them if it cannot.
- **Cancel:** The windup ends if the door is opened first, or the Breacher dies.
- **Nobody to get to:** With no soldier it can walk to, it roams and opens doors like other aliens.
- **In sight:** The windup is on the door (`map.doors[].breach`: start and completion time), sent while it runs whenever either cell of the door is visible to the player. The Breacher itself follows the usual fog rule, so behind its door it is normally unseen; `enemy.breach` is there when it is seen.
- **Counters:** Open the door and shoot before it gives way, set up beyond it, or move elsewhere during the windup.

### 4.5 Signal Leech (`enemy.leech`)

- **Sentries:** A sentry has 140 health (`turrets[].hp`, `maxHp`). Only the Signal Leech attacks sentries; other aliens ignore them. A sentry at 0 is removed and not refunded.
- **Target:** The nearest sentry within 7 tiles that it can see and walk to (`enemy.leech.turretId`), ties by the engine PRNG. It keeps to it until it is destroyed or given up.
- **Attack:** It stops within 2 tiles with a line of fire and takes 35 per hit, four hits for a sentry. A soldier in its own cell is shot instead.
- **Giving up:** After 3 s without sight of the sentry, or 3 s without getting closer, it leaves that sentry alone for 6 s.
- **Otherwise:** It goes for the nearest soldier in sight and shoots from 2 tiles off.
- **Counters:** Cover the sentry with soldiers, shoot the Leech (it is fragile), or leave a sentry where reaching it takes the Leech into the squad's fire.
