# Tutorial & Prologue Flow

## 1. Vision & Goals

To prevent cognitive overload for new players, the game implements a **Guided Progressive Disclosure** flow. Mechanics, UI elements, and screens are unlocked across the first few missions of a new campaign.

The tutorial teaches by letting the player **observe the game playing itself**, then gradually introducing commands from simplest to most complex. This matches the game's design: soldiers are autonomous, and the player's role is strategic intervention.

## 2. Mission 1: The Prologue (Tactical Basics) (ADR 0058)

The player is thrown directly into a scripted tactical scenario. The first several steps are **passive observation** -- the player watches their soldier auto-explore, open doors, and fight. Then the tutorial introduces commands in order of complexity.

### 2.1 Entry & Setup

- **Entry**: Starting a new campaign skips the Sector Map and Equipment Screen entirely. The player immediately enters the Mission 1 Tactical View.
- **Single Soldier**: The prologue deploys exactly one soldier. This eliminates Unit Select complexity (auto-selects the only unit). Slots 2-4 are restricted.
- **The Map**: A prescribed, hardcoded tutorial map (not procedurally generated). Linear layout: Start Room -> Corridor -> Door -> Combat Room -> Objective Room -> Extraction. 10 walkable cells: the door is far enough from the start that the soldier has moved two cells before it opens.
- **Director Suppression**: The Director MUST NOT spawn additional enemies during the prologue. The only enemy is the one pre-placed on the map.
- **The Tutorial Enemy**: Stands in the combat room, out of sight from the start, and does not move or open a door until it sees the soldier. With no player input the soldier moves, a door opens, and the fight begins. From the moment it sees the alien the soldier no longer explores by itself: after the fight it stands until the player gives an order. The extraction point becomes known at that moment, so that Extract can be ordered.

### 2.2 HUD & Highlight System

- **Always-Visible HUD**: The HUD (soldier panel, command buttons, objectives, threat meter) MUST be visible from the start. UI elements are never hidden with `display: none`. While the tutorial only watches and the mission runs (Observe, Doors, Combat), panels MAY be dimmed (reduced opacity) but must remain visible; from the first step that asks for input, and whenever the mission is paused, they are drawn at full strength.
- **Named Control**: The control a directive names is highlighted and never dimmed or disabled, and scrolled into view. On the pause step that is the Pause button; Space and a click on it both complete the step, wherever keyboard focus is.
- **Highlight System**: Relevant UI elements and map cells pulse/glow to direct the player's attention. The highlight is visually distinct (animated border, arrow indicator).
- **Follow-Along Highlighting**: During multi-step menu commands (e.g., Move To Room), the highlight tracks the player's position in the menu hierarchy and moves to the next expected input.

### 2.3 Input Gating

During each tutorial step, only the relevant action is interactive. Other controls are visible but disabled. This prevents skipping ahead while keeping the full UI visible.

- **Watching steps** (Observe, Doors, Combat, UI Tour): no orders are accepted. The game plays itself.
- **Command steps** (from Ignore on): only the gated command type and menu navigation keys (number keys, Q/ESC) are enabled. Other action types are disabled.
- Pausing, resuming and selecting a soldier are accepted on every step.

### 2.4 Honest Difficulty

No invulnerability. The tutorial enemy has a weak attack (5 damage, 30% accuracy) and 200 HP (ten rifle hits), so the soldier wins but the fight lasts long enough to be paused and watched. A player's Ignore order holds here even with the enemy in the soldier's cell, where on other missions the soldier would fight back. The enemy cannot die before the player has ordered Ignore and then Engage: until then its health stops at 1, so the Ignore lesson always has an enemy to hold fire on (voidlock-rfg9e). If the soldier would die, a scripted rescue occurs (Advisor heals to 50% HP with a narrative message) instead of invisible HP clamping.

### 2.5 Scripted Step Sequence (Desktop)

Directives are quoted in the `en-corporate` words.

| # | Step | Directive | Highlight | Completion Condition | Gated Input |
|---|------|-----------|-----------|----------------------|-------------|
| 1 | Observe | "ASSET DEPLOYMENT INITIALIZED. Observe asset autonomous exploration." | Soldier card | Soldier moves 2+ cells from start, or 30 s | None (watching) |
| 2 | Doors | "Structural boundaries (Doors) cycle automatically on asset proximity." | None | A door opens, or 20 s | None (watching) |
| 3 | Combat | "HOSTILE CONTACT. Assets engaging per standard ROE." | Threat meter | The enemy takes damage, or 30 s. The "Hostile contact" message then holds the game | None (watching) |
| 4 | Pause | "Press [Space] (or click Pause) to slow the mission to 0.1x and give orders." | Pause button | Mission paused (0.1x). Skipped if it already is, or the campaign rules forbid pausing | Pause |
| 5 | UI Tour | "Tactical feed overview: Asset telemetry (Top), Command Terminal and Recovery Targets (Right)." with a message naming squad cards, command panel and objectives | None | The message's Continue button. The mission stays paused | None |
| 6 | Ignore | "Test Remote Intervention: Press [2] Engagement > [2] Ignore > [1] your asset." | Each menu entry in turn | Engagement policy set to Ignore | SET_ENGAGEMENT |
| 7 | Resume | "Press [Space] (or click Resume) to resume, and watch your asset hold fire." then, while running, "Your asset is holding fire. Watch the feed." | Resume button while paused | The mission has run unpaused for 2 s of game time | Resume |
| 8 | Engage | "Asset is set to Ignore. Press [2] Engagement > [1] Engage > [1] your asset." | Each menu entry in turn | Policy set to Engage and the enemy is dead | SET_ENGAGEMENT |
| 9 | Move | "Redirect asset to recovery target: Press [1] Orders > [1] Move To Room > click the highlighted square (or press the number on it) > [1] your asset." | Menu entries, then the target square | Soldier is in the objective's cell; skipped if already there. Any other square is refused with the wrong-choice words and sends no order | MOVE_TO |
| 10 | Pickup | "Initiate collection: Press [4] Pickup > [1] Collect Objective > [1] your asset." | Each menu entry in turn | Objective carried | PICKUP |
| 11 | Extract | "Asset secured. Press [5] Extract > [1] your asset to initiate retrieval.", then while it is carried out "Your asset is extracting. Wait for the bar above it to fill." | Each menu entry in turn | Mission Won | EXTRACT |

### 2.6 Scripted Step Sequence (Mobile)

A phone plays the same steps in the same order; only the words for the input change.

| # | Step | Directive |
|---|------|-----------|
| 1 | Observe | Same as desktop |
| 2 | Doors | Same as desktop |
| 3 | Combat | Same as desktop |
| 4 | Pause | "Tap 'Pause' to slow the mission to 0.1x and give orders." |
| 5 | UI Tour | "Interface Overview: 'Roster' holds asset telemetry, 'Targets' the recovery info." |
| 6 | Ignore | "Test Remote Intervention: Tap 'Engagement' > 'Ignore' > your asset." |
| 7 | Resume | "Tap 'Resume' and watch your asset hold fire." |
| 8 | Engage | "Asset is set to Ignore. Tap 'Engagement' > 'Engage' > your asset." |
| 9 | Move | "Redirect asset: Tap 'Orders' > 'Move To Room' > the highlighted square > your asset." |
| 10 | Pickup | "Initiate collection: Tap 'Pickup' > 'Collect Objective' > your asset." |
| 11 | Extract | "Asset secured. Tap 'Extract' > your asset to initiate retrieval." |

On a phone the banner takes its own row above the map, so it hides no soldier or target. Nothing is highlighted on the Observe step, whose soldier card is in a closed drawer. Menu footers speak of taps.

### 2.7 Advisor Messages

Blocking advisor messages hold the game until their Continue button is pressed. A game the player had paused stays paused afterwards. While one is open the banner is hidden and nothing is highlighted: the banner and highlight of the next action appear when it closes.

| When | Title | Subject |
|------|-------|---------|
| Observe begins | "OPERATOR NOTICE: Operation First Light" | The assets explore on their own; watch the feed |
| Combat ends (first damage) | "ALERT: Biological Contact" | Assets engage automatically; the Threat Index |
| UI Tour begins | "Interface Briefing" | Pause slows the mission to 0.1x for orders; where the squad cards, command panel and objectives are |
| Ignore begins | "TUTORIAL: Remote Intervention" | Orders are now authorized |
| Move begins | "NOTICE: Recovery Target Located" | Use the terminal to redirect assets |
| Extract begins | "NOTICE: Recovery Successful" | All assets must reach the retrieval point |

### 2.8 Step Engine

Steps are processed as a sequential state machine (current step index). Only the current step's completion condition is checked each tick. No dependency chains or fragile cross-step checks.

Platform is detected at tutorial start. The appropriate directive text set (desktop or mobile) is loaded. The step engine and completion conditions are identical across platforms.

## 2.9 Tutorial Resilience (ADR 0062)

To prevent soft-locks and account for game state divergence, the tutorial system implements several resilience behaviors:

- **Auto-Skip Pre-conditions**: Before entering any step, the system checks if the completion condition is *already* met. If so, the step is immediately marked as completed without being displayed.
- **Global Forward-Completion**: The system periodically scans *all future steps*. If a future step's condition is met (e.g., player performs a later task early), the tutorial jumps forward to the step immediately following the highest met condition. Jumps are forward-only.
- **Required Actions**: Pause, Ignore, Resume and Engage teach a player action. While the mission runs they are neither skipped nor jumped over, and Ignore and Engage are completed only by an action taken after the step began. The pause step is skipped when the mission is already paused or the campaign rules forbid pausing.
- **Reminder**: A step that waits for the player and has seen no key, click or touch for 20 s says its instruction again more plainly, naming the key or button, with a marker on the control.
- **Paused Mission**: Pausing runs the mission at a tenth of its speed, so a step that needs it to run says to resume and highlights the Pause button: Observe, Doors and Combat, and a command step once the order it asked for is given. The Resume step says so itself, and the UI Tour is read while paused.
- **Dead Alien**: If the alien is already dead at the Resume step, the banner only says to resume, and the step is completed by the resume itself.
- **Banner Words**: A directive names every key or tap the order takes, up to choosing the soldier, in the words on the buttons.
- **Wrong Turns**: A command step starts at the first menu. In a menu its order does not go through, the banner says to press 0 (Back) and highlights it; after another order it says that was not the one asked for.
- **Retry**: A tutorial mission launched again, after Abort or failure, starts at the first step. The debrief of an aborted or lost tutorial, and of any mission the Simulation rules repeat, says the squad is restored; it does not report asset loss.
- **Order Under Way**: While the order a step asked for is being carried out, nothing is highlighted, so the player is not led to give it again and start it over, and the reminder waits. This holds from the moment a soldier is working on it, and the Extract banner says to wait.
- **Unconditional Cancel**: Input gating never blocks a menu's Back keys.
- **Recovery Timeouts**: Observe, Doors and Combat have a maximum duration, which does not run while a message or a pause holds the game. If the trigger doesn't fire within the timeout (e.g., unit gets stuck), the tutorial advances anyway to maintain momentum.
- **State Integrity Enforcement**: If the mission is lost or all units are dead, the tutorial shows a specialized "Mission Failed" advisor message with a "Restart Tutorial" button instead of the standard failure screen.

## 3. Mission 2: The Ready Room (Equipment & Roster)

After surviving the prologue, the player returns to the ship.

- **Entry**: The player starts in the **Ready Room (Equipment Screen)**. The Sector Map is still hidden.
- **Leaving**: Back and Escape return to the main menu, and Campaign opens this Ready Room again, until Mission 2 is done. A campaign saved with a Supply Depot or an Event as its second node shows the map for it.
- **Explanation**: The Advisor explains the roster, equipment slots, and stats.
- **The Survivor**: Whoever wins the prologue is fit again, however hurt, and is in the roster and the squad.
- **Second Soldier**: Slot 2 is unlocked and filled with the first other healthy soldier of the roster. The player deploys up to two soldiers.
- **Lockdown**:
  - Non-essential tabs in the `CampaignShell` (Engineering, Statistics, Settings) are DISABLED or HIDDEN.
  - The Equipment Store is LOCKED.
  - Slot 1 holds the surviving soldier from Mission 1.
- **Launch**: The primary action button is "Launch Mission", sending the player to Mission 2.

### 3.1 Mission 2 (voidlock-tps6g)

Every node that follows the tutorial node is the same simple Combat mission, so the second node is never a Supply Depot or an Event. The rest of the sector map is as the seed makes it. A campaign that skips the tutorial is not changed.

It must be winnable with no orders, with one soldier as well as two, and it takes nothing from the difficulty's enemy counts or from the Director's wave settings:

- **Map**: the size of any rank 1 mission.
- **Objective**: Extract Artifacts with one artifact: pick it up and carry it out, as in the tutorial.
- **Enemies**: one Xeno-Mite at the start. No wave before 60 s, then one Xeno-Mite every 20 s while fewer than two are alive. No other enemy type.
- **Bite**: a mite here does 5 damage, not 15. A full-strength mite that gets into a soldier's cell takes most of their health before it dies, and a lone soldier then falls to the next one.

The node's id ends in `-intro`, which is how the engine, a resumed mission and a replay know it (`src/shared/campaign_types.ts`).

## 4. Mission 3: The Sector Map (Campaign Navigation)

After Mission 2, the strategic layer is introduced.

- **Entry**: The player starts at the **Sector Map**.
- **Explanation**: The Advisor explains node types, paths, and campaign progression.
- **Unlocking**:
  - The Sector Map is fully interactive.
  - Basic Squad Selection is unlocked.
  - The Equipment Store is unlocked in Supply Depot nodes.

## 5. Mission 5+: Advanced Systems

- **Unlocking**: Advanced Mission Setup and the Engineering Bay (meta-progression) are unlocked.
