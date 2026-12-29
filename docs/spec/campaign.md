# Campaign Mode Specification

**Relevant ADRs:**

- [ADR 0003: Campaign System Architecture](../docs/adr/0003-campaign-system-architecture.md)

## 1. Vision & Core Loop

The Campaign Mode transforms Voidlock into a persistent, roguelite experience. The player assumes the role of a Commander aboard the "Voidlock," managing a roster of soldiers and navigating a hostile sector to eliminate a Hive Cluster.

### 1.1 The "Command Bridge" Loop

1. **Bridge View:** Analyze the Sector Map (a branching path of nodes) and select the next destination.
1. **Equipment (Ready Room):** Configure the squad for the chosen node's threat. Recruit, heal, and equip soldiers here.
1. **Mission Execution:** Tactical gameplay.
1. **Debrief:** Full-screen overlay showing mission stats, loot gained, XP earned, and casualties. Replay runs in the background.
1. **Progress:** Return to Bridge. Node is cleared. New paths unlock.

## 2. Campaign Setup & Modes

### 2.1 New Campaign Configuration

When starting a new campaign, the player configures the following:

- **Difficulty Levels:**
  - **Simulation (Easy):** Mission Failure allows Retry. Dead soldiers are recovered on retry.
  - **Clone Protocol (Normal):** Mission Failure kills the soldiers who did not extract. Bodies can be cloned (Revived) for Scrap.
  - **Standard (Hard):** Mission Failure kills the soldiers who did not extract. Death is permanent.
  - **Ironman (Extreme):** Mission Failure deletes the save file.
- **Starting Values** (before custom overrides):

| Difficulty | Credits | Base opening points | Turn length (ms) | Preferred boss firing route (steps) | Tactical Pause |
| --- | --- | --- | --- | --- | --- |
| Simulation | 1000 | 1 | 11500 | 14 | Allowed |
| Clone Protocol | 600 | 3 | 9000 | 6 | Allowed |
| Standard | 400 | 8 | 10000 | 6 | Allowed |
| Ironman | 200 | 9 | 10000 | 14 | Disabled |

The opening budget adds 0.5 per map-width cell beyond six, up to six such cells, then rounds down. Saved campaigns retain their stored preset values. Older campaigns without an explicit turn length use the engine turn duration, and those without a boss route limit have no limit. Shared engine rules apply when a mission is constructed or resumed.

- **Campaign Duration:**
  - **Short:** 7 sectors.
  - **Long:** 13 sectors.
  - The map counts each generated rank as one sector, including the starting rank and the boss rank. Node labels and the campaign header show the sector number and total.
- **Tactical Options:**
  - **Tactical Assist:** Toggle Active Pause (0x) and Slow Motion. If disabled, minimum speed is 1.0x.
- **Seed:** Optional custom seed for the sector map generation.

### 2.2 Game Rules (Fixed)

The campaign follows these fixed progression rules based on **Rank** (the column depth in the Sector Map):

- **Map Generator:** Defaults to **DenseShip** for consistent, high-density layouts.
- **Map Size Scaling:**
  - **Start:** 6x6 (at Rank 1).
  - **Growth:** +1 Width/Height every **2 Ranks**.
  - **Formula:** `Size = 6 + floor((Rank - 1) / 2)`.
  - **Cap:** 12x12.
- **Spawn Point Scaling:**
  - **Formula:** `1 + floor((MapSize - 6) / 2)`.
  - **Result:**
    - 6x6 (Ranks 1-2): 1 Enemy Spawn Point
    - 8x8 (Ranks 5-6): 2 Enemy Spawn Points
    - 10x10 (Ranks 9-10): 3 Enemy Spawn Points
    - 12x12 (Rank 13+): 4 Enemy Spawn Points
- **Enemy Scaling (Director):**
  - **Base Intensity:** ~3 enemies per wave (at Rank 1).
  - **Growth:** +1 Enemy per wave per Rank.

## 3. Gameplay Systems

### 3.1 The Sector Map

- **Structure:** A Directed Acyclic Graph (DAG) flowing from Start to Boss.
- **Rank (Depth):** Represents the progression stage.
  - **Rank 1:** The starting nodes.
  - **Rank N:** The final Boss node.
  - Completing a node advances the campaign to the next Rank.
- **Topology:** Lane-based with no crossing paths. Nodes connect only to the next Rank.
- **Navigation:** Keyboard arrow keys must snap to valid nodes in the graph topology.
- **Node Types:**
  - **Combat / Elite / Boss:** Combat missions.
  - **Supply Depot (Shop):** Purchase equipment/recruits. No combat.
  - **Event:** Narrative choices with Risk/Reward (e.g., Search Derelict, Rescue Signal).

### 3.2 Mission Launch \\u0026 Node Interaction

1. **Select Node:** Player chooses a node on the Sector Map.
   - **Combat / Elite / Boss:** Redirects to the **Equipment Screen** for squad preparation.
   - **Supply Depot (Shop):** Opens a **Shop Modal** over the Sector Map to spend Scrap. The node is cleared immediately upon exit.
   - **Event:** Opens an **Event Modal** for narrative resolution.
1. **Equipment Screen (Combat only):**
   - **Manage Roster:** Assign gear, recruit new soldiers, heal wounded.
   - **Launch:** Clicking "Launch Mission" starts the game immediately.

### 3.3 Objectives \\u0026 Optional Loot

- **Primary Objectives:** Mandatory tasks (Recover Intel, Kill Hive, Escort VIP) required for mission success. These are tracked in the "Objectives" HUD.

- **Optional Loot (Bonus):** Scrap Crates and Intel pickup items found in the world.

  - **Non-Mandatory:** Collecting bonus loot is NOT required to finish a mission or achieve victory.
  - **Tracking:** Bonus loot MUST NOT be listed in the Primary Objectives array or HUD. They are collected purely for resource gain.

- **Earned:** Mission objectives, extraction, elite kills.

- **Spent:**

  - **Recruitment:** Hiring soldiers (auto-generated names).
  - **Healing/Revival:** Restoring status.
  - **Equipment:** Purchasing persistent items.

### 3.4 Progression (XP)

- **Sources:** Mission Win, Survival, Kills.
- **Death Penalty:** Dead soldiers receive **0 XP** and forfeit all mission bonuses.
- **Leveling:** XP thresholds trigger stat boosts (HP, Aim).

### 3.5 Equipment & Inventory

- **Persistence:** Items remain equipped until removed or lost (death).
- **Mandatory Slots:** Soldiers must always have a primary weapon.
- **Global Inventory:** Consumables (Grenades, Medkits) are purchased into a stockpile. Max 2 per type per mission.

### 3.6 Losing a Mission

- **Simulation:** The node stays open with the same map seed. Squad, inventory and resources are as they were before the mission. The attempt earns nothing and leaves no entry in the campaign history.
- **Clone Protocol and Standard:** The node is spent and the campaign advances. A soldier who extracted alive survives, keeps their equipment and earns the XP of a lost mission. A soldier who did not extract is dead: Clone Protocol can revive them, Standard cannot. A loss with nobody extracted wipes the squad.
- **Ironman:** The campaign ends.
- **Boss node:** The campaign ends on every difficulty except Simulation.

A custom death rule changes what happens to the squad and whether a retry is allowed. It does not change that any loss ends an Ironman campaign.

### 3.7 Spent Nodes

A node pays out once. A cleared node, or one that was passed by, cannot be selected, launched or rewarded again.

### 3.8 Roster Limit

At most 12 soldiers can be living (healthy or wounded). The dead take no place, so losses never block recruiting. A clone cannot be revived while 12 soldiers are living.

### 3.9 Injury

- **Sitting out:** A soldier who ends a mission below full health is Wounded (shown as Damaged). They cannot deploy until one node has passed (two for an event injury that takes all their health), then return at full health. Healing them for 50 Credits makes them fit at once.
- **Why:** The save records the cause (mission or event) and, for a mission, the health the soldier was left with.
- **Full health:** A soldier's current health includes what their gear adds. Putting armour on or taking it off moves current and maximum health together.
- **Events:** Damage from an event that leaves a soldier standing does not sideline them; they deploy with the health they have.

## 4. End Game Flow

### 4.1 Victory

- **Trigger:** Completing a **Boss** node mission.
- **Outcome:** "Victory" status. Victory Report screen.

### 4.2 Defeat

- **Triggers:**
  - **Ironman:** Any Mission Loss.
  - **Boss Loss:** On every difficulty except Simulation.
  - **Bankruptcy:** Nothing the player can do puts a healthy soldier on the roster. That means no soldier is healthy, none can be healed (50 Credits), revived (200, Clone Protocol only) or recruited (100), and no Supply Depot or Event ahead would rest the wounded or deliver the means before the next combat.
- **Outcome:** "Defeat" status. Game Over screen. A finished campaign cannot be resumed.
- **Reason:** The campaign records why it ended: nobody extracted from the losing mission, an Ironman mission failed with assets out, the Boss mission failed, or bankruptcy. The Game Over screen states that reason.
- **VIP:** A VIP is not a squad member: they earn no experience, and one left behind on a lost mission is not counted among the dead.
- **Purchases:** Gear and supplies cannot be bought with Credits that are the only way left to field a soldier.

### 4.3 Mission Abort

- **Outcome:** Treated as a lost mission (see 3.6). Every soldier not yet extracted counts as lost. Returns to Campaign Hub or Game Over screen.

### 4.4 Loading a Saved Campaign

- A save from an older version is completed with defaults. A campaign that was never played can have a missing sector map or roster rebuilt from its seed.
- A save from a newer version, a damaged save, or one whose map cannot be finished is refused, and the player is told why. Loading never changes or deletes the stored save.
- A save that cannot be parsed is reported as unreadable. The game copies it aside in browser storage before anything replaces it, and does not replace it if that copy fails.

## 5. Meta-Progression

- **Global Stats:** Lifetime kills, wins, losses tracked across all saves.
- **Engineering Bay:** Spend **Intel** (currency retained after death) to unlock new Archetypes (Heavy, Sniper) and Equipment Licenses for future campaigns.
