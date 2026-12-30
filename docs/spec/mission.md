# Mission Specifications

## 1. Mission Categories (Campaign Nodes)

- **Combat (Standard):** 1 Primary Objective.
- **Elite (Hard):** 2 Primary Objectives.
- **Boss (Final):** 3 Primary Objectives. Triggers Campaign Victory.

A standard (Default) Combat mission's objective is a Data Disk and, like every _Combat_ mission, it also needs a soldier to extract. On a campaign node it is the map's first disk, and any further disk on the map is a Scrap Crate. Custom play requires every disk on the map.

A _Search & Recover_ mission requires only its Artifacts. A Data Disk on its map is a Scrap Crate. Regular campaign Search & Recover missions place up to two artifacts, limited by squad size and placement. Placement prefers reachable cells within one map width in walking steps from extraction and falls back to other reachable cells when needed. The introductory mission uses its own placement rules.

## 2. Primary Objectives

| Type | Goal | Survival/Extraction Requirement |
| :-------------------- | :--------------- | :-------------------------------------------------------------------------- |
| **Recover Intel** | Upload Data Disk | The **Data Disk** is uploaded after a 3s interaction. No extraction needed to succeed (see 3.3). |
| **Search & Recover** | Secure Artifact | The **Artifact** must be carried to Extraction. If the carrier dies, it drops and another soldier can recover it. |
| **Extermination** | Destroy Hives | None needed to succeed. Destroying all Hives decides the result (see 3.3). |
| **Escort VIP** | Extract VIP | The **VIP** must reach the Extraction Zone alive. |

## 3. Success & Failure Conditions

**3.1 Success:**

- **Objective Complete:** All Primary Objectives are met.
  - _Extermination_: Hives destroyed.
  - _Recover Intel_: Data Disks uploaded.
  - _Search & Recover_: Artifact extracted.
  - _Escort_: VIP extracted.
- **Expendability:** Soldier survival is **NOT** a requirement for success. A mission is a success even if the entire squad is wiped, provided the objectives (including required extractions) were completed.

**3.2 Failure:**

- **VIP Death:** Death of the VIP fails the escort objective for good and loses the mission. The mission does not end on the spot (3.3).
- **Total Wipe (Pre-Objective):** All soldiers die before the objectives (Hives, Uploads, etc.) are completed.
- **Total Wipe (Pre-Extraction):** For Search & Recover, all soldiers die while the Artifact is still on the ship.

**3.3 When a Mission Ends:**

- A mission keeps running until every soldier is dead or extracted, with the escort exception below. Meeting the objectives does not end it (voidlock-ocs91).
- When every living soldier carries an Artifact and another is still on the floor, the mission can no longer be won. An AI squad then leaves with what it has instead of finishing other objectives.
- For _Recover Intel_ and _Extermination_ the objectives alone decide the result: once they are met the mission is a success even if nobody gets out. Soldiers lost on the way out are real casualties.
- _Combat_, _Search & Recover_ and _Escort_ missions also need at least one soldier or VIP to have extracted.
- A VIP's death does not end the mission: it runs until every soldier is dead or extracted and then resolves as a loss. Soldiers who extract survive it, as on any lost mission, and an AI squad heads for extraction as soon as the VIP is dead.
- Soldiers extracting autonomously or via Extract → All Units wait at the zone for a living, rescued VIP to extract. An individual Extract order can send a soldier out ahead of the VIP.
- When every soldier is dead or extracted, a living VIP with an extraction channel in progress on the zone keeps the mission running. Finishing the channel completes the escort. If the VIP dies or their channel is interrupted with no soldiers left, the mission ends in a loss. A VIP without an extraction channel on the zone is left aboard, even if the squad reached them (voidlock-ncgne, voidlock-y9qhi).

## 4. Mission Entities

- **Artifacts:**
  - Physical relics that must be carried by a soldier.
  - **Indestructible:** Cannot be destroyed.
  - **Recovery:** If the carrier falls, the Artifact is dropped and can be picked up by survivors.
  - **Quantity:** A mission starts with no more carried Artifacts than soldiers deployed (VIPs do not count), and always with at least one. A soldier carries one Artifact and cannot return after extracting, so a mission must be winnable by the squad that starts it. Deaths during play may still make it unwinnable.
- **Data Disks:**
  - Stationary terminals or drives.
  - **Quantity:** Each mission contains a maximum of **3** Data Disks.
  - **Upload:** Requires a 3-second channeling action to "Upload." Once uploaded, the objective is complete.
- **Hives:** Static biological targets for destruction.
- **VIPs:** Unarmed personnel that must be escorted to safety. Unlike items, they CAN be killed.
  - **Awaiting Rescue:** Until a soldier reaches them, no alien of any kind targets, fires on or locks them in melee. From then on they are as vulnerable as any unit.
- **Scrap Crates:** Optional bonus loot; not required for mission success.
  - **Quantity:** Each mission contains **0-3** optional Scrap Crates.
  - **Value:** Each crate is worth approximately **20%** of the base mission scrap reward.

## 5. Deployment Phase (Optional)

Before the mission timer starts (Tick 0), the player has an optional opportunity to tactically place their squad.

- **State:** The game starts in a "Deployment" state. The map is visible (Fog of War applies, but spawn room is revealed). Time is **PAUSED**.
- **Interface:**
  - **Quick Start:** A prominent "START MISSION" button is available immediately. Clicking it without moving units accepts the default random positions.
  - **Interaction:**
    - **Drag & Drop:** Player can drag a soldier from their default position to any valid Spawn Tile (highlighted Green).
    - **Overlapping Deployment:** Dragging a soldier onto an occupied spawn tile adds them to the tile. Multiple soldiers (up to 4) can share the same spawn point.
- **Constraints:**
  - If the player engages with deployment, all squad members must be on valid tiles before "START" is enabled.
  - If skipped, the engine proceeds with the pre-assigned random positions.
