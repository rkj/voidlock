# Command System & AI Behaviors

## 1. Command Protocol

All interactions with units are mediated through the `Command` object structure. Commands can be issued by the Player (UI) or Autonomous AI Agents.

### 1.1 Command Types

| Command | Payload | Description |
| :---------------- | :------------------------------------------------------------ | :---------------------------------------------------------------------------- |
| `MOVE_TO` | `target: Vector2` | Move to a specific cell. Pathfinding handles obstacles. |
| `STOP` | - | Clear command queue and halt immediately. |
| `HOLD` | - | Enter stationary mode. Unit does not move; firing behavior follows current engagement policy. |
| `SET_ENGAGEMENT` | `mode: "ENGAGE" \| "IGNORE"` | **ENGAGE**: Auto-attack visible enemies. **IGNORE**: Hold fire (Stealth/Run), except while `OVERWATCH_POINT` is active. |
| `OPEN_DOOR` | `doorId: string` | Interact with a door. Unit moves to interaction range first. |
| `USE_ITEM` | `itemId: string`, `target?: Vector2`, `targetUnitId?: string` | Use an inventory item. May require channeling (e.g., Medkit). |
| `OVERWATCH_POINT` | `target: Vector2` | Move to a strategic point (Intersection/Dead End) and hold angle. While active, always auto-fire visible enemies. |
| `EXPLORE` | - | Autonomous behavior: Move to nearest unexplored Fog of War. |
| `ESCORT_UNIT` | `targetId: string` | Form a protective formation around a target unit. |
| `PICKUP` | `targetId: string` | Move to and pick up a World Item (Loot). |
| `EXTRACT` | - | After Unit Select confirmation, immediately issue an extraction order: move to the Extraction Zone, then channel extraction on arrival. |

> **Note:** `ATTACK_TARGET` has been removed. Soldiers autonomously prioritize targets based on logic (See Section 3).

## 2. Timed Actions (Channeling)

Certain actions require the unit to remain stationary and focus for a duration.

### 2.1 Mechanics

- **State:** Unit enters `UnitState.Busy` (or `Channeling`).
- **Duration Formula:**
  - All timed actions follow the global speed normalization rule.
  - `Actual Duration = Base Time * (SPEED_NORMALIZATION_CONST / Unit Speed)`
  - `SPEED_NORMALIZATION_CONST` = 30.
- **Exclusivity:**
  - Only one unit can channel the `PICKUP` or `USE_ITEM` (on object) action on a specific world entity at a time.
  - If multiple units are ordered to pick up the same item, only the first to arrive begins channeling; others will remain idle or follow their autonomous fallback.
- **Interruption & Cancellation:**
  - **Voluntary:** Issuing a `STOP` or `MOVE` command cancels the action immediately.
  - **Involuntary:** Taking damage does **NOT** interrupt (unless unit dies).
  - **Self-defence:** A soldier at a timed action shoots as one standing still does, at whatever alien their engagement policy lets them fire at. The action goes on while they shoot. Fire held by the AI to get somewhere is given back first; a player's `IGNORE` stands.
  - **Automatic Cancellation:** If the target item or objective disappears (e.g., picked up by another unit) while a unit is moving toward it or channeling, the command is automatically cancelled and the unit reverts to its previous or default state.
  - **Threats:** A soldier acting for itself does not start to pick up, collect or extract while an alien in sight is within 3 cells. A player's pickup or extraction order is not held back.

### 2.2 Standard Durations (Base Time)

- **Artifact Pickup:** **3.0 Seconds**.
- **Extracting:** **5.0 Seconds**.
- **Medkit / Mine:** **3.0 Seconds** (See [Items](items.md)).

## 3. Specialized Commands

### 3.1 Escort Command (`ESCORT_UNIT`)

- **Target:** High-Value Friendly Unit. Must be one of:
  - **VIP**: Unit with the `vip` archetype.
  - **Artifact Carrier**: Any unit currently carrying a mission objective (has a non-null `carriedObjectiveId`).
- **Behavior:** Participating units form a protective screen around the target.
  - **Vanguard:** 1 Unit moves to the tile _ahead_ of the target.
  - **Rearguard:** 1 Unit moves to the tile _behind_.
  - **Bodyguard:** Remaining units stay adjacent to the target.
- **Synchronization:** Escorts dynamically adjust speed to match the target.
- **AI State:** Disables autonomous wandering.

### 3.2 Overwatch Point (`OVERWATCH_POINT`)

- **Targets:** Restricted to **Intersections** and **Dead Ends** (identified by the Map Analysis).
- **Behavior:**
  1. Unit moves to the specified point.
  1. Upon arrival, unit faces the `target` direction.
  1. Unit enters `Stationary` state, gaining accuracy bonuses.
  1. **Engagement Override:** Overwatch ignores `ENGAGE/IGNORE` and always auto-fires visible enemies.
  1. **AI Override:** Disables autonomous wandering while Overwatch is active. A new move order replaces the hold and returns control to the soldier’s normal AI on arrival.

### 3.3 Use Item (`USE_ITEM`)

- **Behavior:** See [Items & Abilities](items.md).
- **Cost:** Consumes 1 item from Squad Inventory.

### 3.4 Pickup & Extract

- **PICKUP:** Moves to a World Item. Upon arrival, performs Timed Action (3.0s). Adds item to inventory.
- **EXTRACT:** Command executes immediately. Unit starts moving to the Extraction Zone at once; on arrival, it performs the Timed Action (5.0s). Unit is then removed from map (Saved).
  - **Combat on the way:** The order does not change the unit's engagement policy, and the walk is fought as under a move order: in `ENGAGE` the unit stops to fire at enemies in range and then goes on; in `IGNORE` it holds fire and runs. This holds whether the player or the AI gave the order, for a soldier carrying an Artifact and for a wounded soldier leaving alone.
  - **Channel:** The soldier defends themself (2.1). Neither damage nor an enemy in contact interrupts it.

### 3.5 Hold Position (`HOLD`)

- **Movement:** Unit enters a stationary state and does not pathfind.
- **Combat:** Hold respects engagement policy. In `ENGAGE`, the unit auto-fires visible enemies. In `IGNORE`, the unit holds fire.
- **Override Scope:** Hold only blocks movement/exploration; issuing a new move/order exits Hold.

## 4. AI Behavior & Targeting

### 4.1 Autonomous Targeting Logic

Soldiers decide _who_ to shoot based on a priority heuristic, removing the need for manual targeting.

1. **Stickiness:** If already attacking a target ($T$), continue attacking $T$ unless:
   - $T$ dies.
   - $T$ leaves Line of Fire (LOF).
   - $T$ moves out of range.
1. **Priority (New Target):**
   - **Score = (MaxHP - CurrentHP) + (100 / Distance)**
   - _Logic:_ Prioritize **Weakest** enemies (Kill confirm) > **Closest** enemies (Immediate threat).
   - If scores are equal, pick the Closest.

### 4.2 Default Behavior

- **Mission Start:** All units automatically receive an `EXPLORE` command upon deployment.
- **Idle Fallback:** If a unit completes its queue and has no active command, it reverts to `Idle` (Stationary) but maintains its `ENGAGEMENT` policy (Shoot if visible).

## 5. Command Queueing

- **Default Behavior:** Issuing a command **CLEARS** the current queue and executes immediately.
- **Queueing (`Shift` Key):** Holding `Shift` while issuing a command **APPENDS** it to the end of the queue.
- **Queue Display:** The UI should visualize the queued path/actions.

## 6. Debug & System Commands

These commands facilitate testing, balancing, and state reproduction.

| Type | Direction | Payload | Description |
| :--------------------- | :------------- | :--------------------- | :----------------------------------------------------- |
| `TOGGLE_DEBUG_OVERLAY` | Main -> Worker | `{ enabled: boolean }` | Toggles debug visualizations (Coordinates, Raycasts). |
| `TOGGLE_LOS_OVERLAY` | Main -> Worker | `{ enabled: boolean }` | Toggles Line-of-Sight polygons (Gradients). |
| `QUERY_STATE` | Main -> Worker | `null` | Requests an immediate state snapshot. |
| `STATE_UPDATE` | Worker -> Main | `GameState` | The serialized world state, including command history. |

## 7. UI Interaction & Menu Flow

### 7.0 Unit Selection Model

- There is **no** persistent "currently selected soldier" state on the map.
- Any command that applies to one or more units must pass through **Unit Select** before execution.
- `EXTRACT` does **not** use Target Select.

### 7.1 Menu Hierarchy

**Navigation:** `Q` or `ESC` to Go Back.

1. **Top Level (Action Select)**

   - `1. ORDERS` -> Transitions to **Orders Select**.
   - `2. ENGAGEMENT` -> Transitions to **Mode Select**.
   - `3. USE ITEM` -> Transitions to **Item Select**.
   - `4. PICKUP` -> **Target Select** (Visible Items).
   - `5. EXTRACT` -> **Unit Select** (no target selection). Executes immediately after unit confirmation.

1. **Orders Select**

   - `1. MOVE TO ROOM` -> **Target Select** (Room IDs).
   - `2. OVERWATCH INTERSECTION` -> **Target Select** (Intersections 1-9).
   - `3. ESCORT` -> **Unit Select** (Friendly Units).
   - `4. EXPLORE` -> **Unit Select**.
   - `5. HOLD` -> **Unit Select**.

1. **Target Select**

   - Displays overlays on map.
   - Selection sets the `target` Vector2 for the command.

1. **Unit Select**

   - Selects which units receive the command (`u1`, `u2`, `ALL`).
