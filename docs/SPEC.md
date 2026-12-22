# Rube: Game Design and Build Spec

Dec 8, 2026 · @Austin

## Overview

**Rube is a puzzle-automation incremental: build chain-reaction machines that turn one marble into thousands of coins, then spend those coins on parts that make bigger, stranger machines.** It is a premium PC game (Steam, $5.99 target) with a browser demo, a 6–10 hour main game, a real ending and an optional post-game.

### Design pillars

1. **The machine is the number.** Every bit of growth is visible: more marbles, longer chains, bigger payouts that burst across the screen. No hidden multipliers on a dashboard.
2. **Clever beats grindy.** A smarter machine always out-earns waiting. Idle income exists, but it is tied to machines the player built.
3. **Watchable in 5 seconds.** Any running machine should make a good GIF. Big chain reactions are the trailer.
4. **Finishable.** One clear goal (power the Grand Contraption), reached in 6–10 hours. Post-game is optional.
5. **Deterministic and fair.** The same machine always produces the same result, on every computer. That is what makes scores, replays and sharing trustworthy.

### Scope targets

| Item | Target |
| --- | --- |
| Main game length | 6–10 hours |
| Workshops (worlds) | 5 + finale |
| Machine parts | \~24 at launch |
| Puzzle challenges | \~40 |
| Platforms | Windows, macOS, Linux (Steam); browser demo (itch.io) |
| Price | $5.99, no microtransactions |

### What Rube is not

- Not a dashboard of upgrade buttons. Upgrades are parts and part tiers you place.
- Not a timed click-the-shapes run. There is no timer pressure on building.
- Not a full sandbox physics toy. Parts snap to a grid, and behavior is predictable on purpose.

## Art direction

**Eccentric Victorian inventors in a steampunk workshop, with Factorio's readable industrial density.** Prototype art is AI-generated to move fast; every asset loads through a manifest so it can be swapped for commissioned art without code changes.

### Look

- **Setting:** cluttered inventors' workshops in side view (gravity runs down the screen). Brass, copper, riveted iron, walnut workbenches, green-glass gauges, warm lamplight, steam vents.
- **Factorio influence:** parts read instantly at small sizes, machines look dense and purposeful, and everything moving looks mechanical: gears turn, belts crawl, pistons thump.
- **Characters:** society members appear as portrait cameos on the handwritten notes (monocles, goggles, wild hair, one suspicious pigeon). No animated characters needed for the prototype.
- **UI:** parchment and brass-plate panels, never the dark-blue dashboard look of the clone wave.

### Palette

| Role | Name | Hex |
| --- | --- | --- |
| Primary metal | Brass | #B08D57 |
| Secondary metal | Copper | #B87333 |
| Background | Soot | #2B2622 |
| UI panels | Parchment | #E8DCC2 |
| Accent / highlights | Verdigris | #4F8A7B |
| Coins and payouts | Gold | #F2C14E |
| Warnings, invalid placement | Signal red | #C0392B |

### AI art pipeline

1. **Lock one style prompt** and a reference sheet of 6–8 approved images; reuse the same prompt prefix for every asset so sprites match.
2. **Sprite specs:** transparent PNG, orthographic side view, 128 px per grid cell, light from the top left, no baked shadows on the ground.
3. **Animate in code, not in frames:** gears, fans and pendulums are separate layers that the renderer rotates or moves. One clean sprite per moving piece, far easier to generate consistently.
4. **Human cleanup pass** on every asset: trim, fix edges, align to the grid, match the palette.
5. **Asset manifest** (`assets/manifest.json`) maps each part id and tier to its sprite layers, anchor points and draw order. Missing art falls back to flat placeholder shapes, so code never blocks on art.
   Schema (validated by `packages/render/src/manifest.ts`): `{ version: 1, cellPx: 128, parts: { <partId>: { "1"|"2"|"3": { layers: [{ src, anchor?, at?, z?, motion? }] } } } }`. `src` is relative to the manifest; `anchor` is the image pivot (0..1); `at` is where the pivot sits in cells from the unrotated footprint's top-left; `z` is draw order. `motion` is `{ kind: "spin", turnsPerSecond }` (gears, fans) or `{ kind: "swing", amplitudeDeg, periodSeconds }` (pendulums), animated by the renderer while a machine runs. A missing tier uses the nearest lower tier. The renderer applies rotation and flip to sprite layers; flat fallbacks are drawn from the part's own collider geometry (`partShapes` in core), so they always match the physics.

### Launch note

Steam asks developers to disclose AI-generated content on the store page. The research brief found that the most-played Next Fest demos carried no such disclosure, so plan to replace the most visible assets (capsule, key art, trailer shots, the Garage parts) with commissioned art before Next Fest. The manifest makes that a content swap, not a rewrite.

## Core loop

**Build, run, earn, upgrade.** The player builds a machine, runs it, and spends the coins on new parts. Two feeders keep it fresh: puzzle challenges hand out blueprints, and saved machines keep earning while the player is away.

&#91;embedded content: core loop · 4 steps, 2 feeders\]

The loop has no way to earn that bypasses building, so a better machine is always the answer.

### Moment to moment

- **Build mode (paused).** Grid-snapped placement, rotate, drag, delete, undo/redo. The simulation does not run while editing. A ghost preview shows each part's path or arc.
- **Run mode.** The machine drops marbles from its Source at a fixed rate. Marbles hit parts, trigger chain reactions, and end in Bins that pay out. Speed controls: 1x, 2x, 4x, plus a pause and step-one-tick button for debugging.
- **Controls (M2).** Tray buttons or keys 1–3 pick a part; click places it (the tool stays selected, except the Source, which is one per machine). R rotates, F mirrors a ramp, [ and ] change ramp length, drag moves a placed part, right-click deletes, Delete removes the selected part, Esc drops the tool. Ctrl+Z undoes, Ctrl+Y or Ctrl+Shift+Z redoes. Space starts a run from build mode and pauses or resumes in run mode; . steps one tick; 1–3 pick 1x/2x/4x while running; Esc returns to build. The ghost is verdigris when valid and signal red with the reason shown when not. Build mode draws the Source's drop line; arcs for launchers come with those parts.
- **Menus (M4).** The web build opens on a title screen: enter the Garage, puzzle challenges (with the stars earned), settings, and a **Wishlist on Steam** link (a placeholder store search until the app id exists, M6). Settings: sound on/off, volume, the speed runs start at, show keyboard help, and Start over (erases progress after a second click; settings stay). The Bench HUD adds a menu button, **Challenges** (with the blueprint count) and settings. Challenges: the list shows each challenge's target, tray and stars; inside one the HUD shows the target, progress, seconds left and best stars, the tray shows copies left, and the run bar has **Skip to result** and **Clear**. The result screen shows the stars, each metric against its threshold, blueprints earned and the histograms, with Improve it, Next challenge (N) and Challenge list. Esc leaves the list for the Bench.
- **Controls (M3).** The Garage tray has all eight parts on keys 1–8, each showing the price of the next copy and a tier button (pips plus the next tier's price). F mirrors ramps, splitters, domino rows and seesaws; P cycles a splitter's pattern; R does nothing on parts that only work upright (Bumper, Splitter, Domino Row, Seesaw) and says so. The ghost also turns red with "Needs N coins" when the player can't pay. The bottom bar adds **+2 cols** (grid expansion, with its price) and **Code** (export the machine code, or paste one to import). The HUD shows coins, the run's best combo, and the Grand Contraption delivery bar with a **Deliver** button. Payouts land in the coin balance as they happen, not when the run stops.
- **Payout feedback.** Each payout pops as floating coin numbers at the bin. Combos (one marble triggering 3+ payouts) get escalating sound pitch and particle bursts.

### Idle layer

- A machine that earns at least once in 60 seconds of run time can be **saved as a Production Line** (limited slots, upgradable).
- Production Lines earn at their measured coins-per-minute while the game is closed, capped at 8 hours, at 50% efficiency. Watching them live runs at 100%.
- Offline earnings are computed from the measured rate, not by simulating physics offline.

## Parts catalog

**26 parts across 5 workshops, each workshop adding one new physical idea.** Costs and stats are starting tuning values; all live in `data/parts/*.json` so designers can rebalance without code changes. Each part has 3 tiers bought with coins (tier 2 = 4x base cost, tier 3 = 16x).

| Part | What it does | Workshop | Base cost (coins) | Key tunables |
| --- | --- | --- | --- | --- |
| Marble Source | Drops marbles at a fixed rate; one per machine | 1 Garage | free | rate 1/s (T2 2/s, T3 4/s) |
| Ramp | Static angled track, 1–4 cells long | 1 Garage | 5 | friction 0.1 |
| Bin | Catches marbles, pays out, removes the marble | 1 Garage | 10 | payout 1 (T2 3, T3 10) |
| Funnel | Gathers marbles into one exit | 1 Garage | 15 | width 3 cells |
| Bumper | Bounces marbles hard; pays 1 coin per hit | 1 Garage | 25 | restitution 1.2, 0.5s cooldown |
| Splitter | Sends marbles left, right, left, right | 1 Garage | 40 | pattern L/R or L/L/R |
| Domino Row | Falls when hit; last domino triggers what it touches | 1 Garage | 60 | 5 dominoes, resets after 3s |
| Seesaw | Tips when weighted, launches whatever is on the other end | 1 Garage | 80 | pivot strength |
| Gear Lift | Carries marbles straight up | 2 Clockworks | 150 | speed 2 cells/s |
| Conveyor | Moves marbles sideways | 2 Clockworks | 120 | speed 3 cells/s |
| Timer Gate | Opens every N seconds, batching marbles | 2 Clockworks | 200 | interval 2s |
| Pendulum | Swings and smacks marbles along | 2 Clockworks | 250 | period 1.5s |
| Spring Launcher | Fires a marble on contact | 2 Clockworks | 300 | launch force, angle |
| Duplicator Press | 1 marble in, 2 marbles out, 1s cooldown | 3 Foundry | 1,000 | output 2 (T3 3) |
| Magnet | Pulls steel marbles within a radius | 3 Foundry | 800 | radius 3 cells |
| Steel Marble mod | Source emits heavy marbles worth 3x | 3 Foundry | 1,500 | value multiplier |
| Furnace | Melts 5 marbles into a gold marble worth 10x | 3 Foundry | 2,000 | input count |
| Crusher | Smashes marbles into 3 shards worth 0.5x each | 3 Foundry | 1,200 | shard count |
| Fan | Blows marbles in a cone | 4 Observatory | 5,000 | force, range 4 cells |
| Pneumatic Tube | Sucks a marble in and delivers it anywhere | 4 Observatory | 8,000 | travel time 0.5s |
| Float Zone | Low gravity area | 4 Observatory | 6,000 | gravity x0.3 |
| Portal Pair | Teleports, keeping velocity | 4 Observatory | 12,000 | one pair per tier |
| Pressure Plate | Sends a signal when hit | 5 Power Plant | 20,000 | signal range |
| Wire | Carries signals between parts | 5 Power Plant | 1,000 | length per cell |
| Piston | Pushes when signaled | 5 Power Plant | 30,000 | force |
| Tesla Coil | When signaled, pays every bin in range at once | 5 Power Plant | 50,000 | range, multiplier |

**Ramp orientation.** A ramp is `config.length` cells long (1–4) and drops most of one cell across its length. Unrotated it slopes down to the right; `config.flip = 1` mirrors it to slope down to the left, and `rot` turns it in quarter turns (rot 1 and 3 make steep chutes). Rotating a ramp 180° gives the same slope, which is why flip exists.

**Garage part behaviors (M3).** Each is scripted by its behavior over plain colliders, so it does the same thing every run:

- **Funnel** (3×2): two walls slant from a 3-cell mouth to a one-marble neck; tiers lower wall friction.
- **Bumper** (1×1): a post that kicks a touching marble away from its centre at its arrival speed × 1.2, clamped to `minKick`–`maxKick`, and pays its tier payout (1/2/5) at most once per `cooldownTicks` (30, 0.5 s). Kicks always lean at least `minSideways` off vertical (alternating sides for a dead-centre hit), so nothing balances on top. Upright only.
- **Splitter** (1×1): a shelf with a sensor; each marble that drops in is thrown left or right at `kickSpeed` (tier 3/4/5 cells/s) following its pattern, `config.pattern` 0 = L/R or 1 = L/L/R, mirrored by `config.flip`. Upright only.
- **Domino Row** (5×1): five dominoes on a floor. A marble hitting the first domino (or a trigger) knocks them over one every `delayTicks`; each landing pays the tier payout (1/2/4) on the hitting marble's combo chain, and the last one **triggers** the part in the next cell along (another Domino Row starts falling; a Seesaw tips). The row stands back up `resetTicks` (3 s) after it fell, but only once no marble is on it, so rising dominoes never fling marbles. `config.flip` makes it fall left. Upright only.
- **Seesaw** (3×2): a plank on a fulcrum resting tilted (`tiltRadians` from data) with a lip at each end, so marbles wait at the low end. A marble landing on the raised end tips it over `tipTicks`, launching what waits on the other end up and outward at `launchSpeed` (tier 9/11/13); a trigger tips it too. `config.flip` starts it tilted right. Upright only.

Moving pieces (dominoes, the plank) are kinematic bodies posed by their behavior with angles that are fractions of an exact quarter turn or values from data; `Snapshot.bodies` reports their poses so the renderer can draw them.

**Marbles leave play** when they fall more than `despawnMarginCells` (data/sim.json) outside the grid; the Sim emits a `lost` event.

### Payout rule

Every payout = bin value × marble value × combo multiplier. A **combo** is a chain of payouts triggered by one marble's path, counted while each next payout lands within 2 seconds of the last. Multiplier = 1 + 0.25 per step, capped at 5x. Combos are the main reason to build clever chains instead of rows of bins.

As built (M3): the window and multiplier live in `data/sim.json` (`combo`). Bins pay and remove the marble; Bumpers and Domino Rows pay without removing it, so a marble that hits two bumpers and a bin scores ×1, ×1.25, ×1.5. A Domino Row's payouts land after the marble has moved on, so they go to the marble's chain, not to the marble itself. Payouts are not rounded (combo steps make quarter coins, which are exact in floating point); the HUD shows whole coins and only whole coins can be spent or delivered.

## Economy and progression

**Three currencies, one direction: coins buy things, blueprints unlock things, patents make everything permanently better.** Growth runs roughly 20–25x per workshop, so numbers feel big without needing scientific notation until the post-game.

### Currencies

| Currency | Earned by | Spent on | Resets? |
| --- | --- | --- | --- |
| Coins | Machine payouts, production lines | Placing parts, part tiers, grid expansions, production slots | Per workshop (see Patents) |
| Blueprints | Solving puzzle challenges (1–3 per challenge by star rating) | Unlocking a part type (each part needs 1 blueprint + coins) | Never |
| Patents | Completing a workshop; 1 bonus patent per 3-star machine | Permanent perks: +10% payouts, faster Source, extra production slot, cheaper tiers | Never |

### Formulas

- **Part cost by copies placed:** `cost(n) = base × 1.15^n`, where n = copies of that part already placed in the current machine. Stops spam-placing the best part.
- **Tier cost:** `tierCost(t) = base × 4^(t-1)`. Tiers apply to every copy of that part.
- **Grid expansion:** each workshop starts at 16×12 cells; each +2 columns costs `gridBase × 2.5^k`. Space is the real puzzle constraint.
- **As built (M3):** growth rates live in `data/economy.json`; every price rounds to whole coins and powers are repeated multiplication (no `Math.pow` in core). A part's tier base is `tierCostBase` when its data file has one, otherwise `baseCost`; the free Source needs one. The machine's parts are always paid for: an edit (place, delete, import, undo, redo) charges or refunds the change in the machine's total part cost, so deleting any copy refunds what the last copy cost, and undoing a delete charges again (refused with a reason if the player has since spent the coins). Grid expansions add columns on the right, are not undoable, and stop at `gridExpansion.max` per workshop (Garage: `gridBase` 300, 4 expansions, up to 24×12). A workshop opens with `startCoins` (Garage: 30, enough for a Ramp and a Bin under the free Source).
- **Offline earnings:** `measuredCPM × minutesAway × 0.5`, minutes capped at 480.
- **Refunds:** deleting a part refunds 100% in build mode. Experimenting must be free.

### Workshop progression

Each workshop has a delivery goal: send coins to the Grand Contraption to finish it. Delivering is optional per workshop beyond the goal, which makes excess grinding pointless.

| Workshop | New idea | Delivery goal (coins) | Target play time |
| --- | --- | --- | --- |
| 1 Garage | Gravity, bounce, dominoes | 10,000 (was 1,000; see below) | 45 min |
| 2 Clockworks | Timing and lifting | 25,000 | 1h 15m |
| 3 Foundry | Transforming marbles | 500,000 | 1h 30m |
| 4 Observatory | Air, low gravity, teleport | 10,000,000 | 1h 45m |
| 5 Power Plant | Signals and logic | 250,000,000 | 2h |
| Finale | Grand Contraption | uses all parts | 30–45 min |

Total: about 8 hours main game.

**Garage pacing (M3).** With the original numbers (goal 1,000, tier prices from `baseCost`), the scripted player in `tools/balance-sim/src/garage.ts` (`npm run balance:garage`) finished the Garage in about 6 minutes: bin tier 3 pays 10 per marble for 160 coins, and a bumper machine at tier 2 earns over 1,000 coins a minute by minute 4. To land in the 30–60 minute target without touching anything physical (so every golden replay holds), M3 raises only prices and the goal: `tierCostBase` Source 150, Bin 150, Bumper 120, Splitter 100, Seesaw 150, Domino Row 200; `gridBase` 300; Garage goal 10,000. The scripted expert, who already knows working machines and builds each in 60 s, now finishes in about 22 minutes, with no wait between purchases over 5 minutes; a first-time player should land in the target range, which M4 playtests confirm. The later workshops' goals above should scale by the same 10x when they are built (M5), to keep the 20–25x ladder.

### Patents (prestige-lite)

Finishing a workshop moves the player on with a fresh coin balance, a fresh grid, and every patent earned so far. Earlier workshops stay open for challenges and production lines. There is no repeated reset of the same content in the main game; that lives in the post-game.

### Pacing guardrails

- First coin within 5 seconds of starting; first purchase within 15 seconds.
- A new part or tier is affordable at least every 3 minutes of active play in workshops 1–2, every 5 minutes after.
- No point where the best action is "wait 10+ minutes". If playtests find one, add a challenge or lower a cost.
- Automated balance check: a script simulates a scripted "reasonable player" build order per workshop and flags gaps over these limits.

## World structure

**Five workshops feed one Grand Contraption; finishing it is the ending.** Framing stays light: the player has joined an eccentric inventors' society that has spent a century building a machine nobody remembers the purpose of. Short handwritten notes from past members appear as parts unlock (1–2 lines each, written by a person, not generated).

### Each workshop contains

- **The Bench:** the free-build grid where the player earns coins toward the delivery goal.
- **8 puzzle challenges:** fixed starting layout, a limited parts tray, and a target (e.g. "earn 500 coins in 30 seconds", "get one marble into every bin", "trigger a 10-step combo"). Stars for meeting the target, using fewer parts, and fitting in fewer cells.
- **A new-idea showcase:** the first challenge in each workshop teaches its new part with no text tutorial, just a layout that only works one way.
- **Production line slots:** 1 in Garage, +1 per workshop, more via patents.

### The Grand Contraption (finale)

A huge, pre-built machine spanning all five workshop themes with gaps the player fills. Each gap is a mini-challenge using that workshop's parts. When the last gap is filled, one marble runs the entire machine in a single unbroken 60–90 second chain, the camera following it. That run is the ending, the credits roll over it, and it should be the game's best trailer shot.

### Post-game (optional)

- **Overtime:** endless mode with real prestige layers, scientific-notation numbers and patent upgrades with no cap. For the long-haul incremental fans.
- **Daily Machine:** one seeded challenge per day, same for everyone, with a global leaderboard and efficiency histogram.
- **Sandbox:** all parts unlocked, unlimited coins, no scoring. Feeds machine sharing.

## Scoring and sharing

**Every challenge is scored on three axes, and players see where they rank on each.** This is the long-tail hook for puzzle fans and the main source of shareable bragging.

### Metrics per challenge

| Metric | Definition | Better is |
| --- | --- | --- |
| Output | Coins earned in the fixed test window (e.g. 30 s of simulation) | Higher |
| Parts | Total part cost spent on the solution | Lower |
| Footprint | Grid cells occupied by the bounding box of placed parts | Lower |

After a solve, show three histograms of all players' results with the player's mark on each. Data comes from Steam leaderboards (one leaderboard per metric per challenge), so no custom server is needed at launch.

### As built (M4)

- **Running a challenge.** The machine is the fixed parts followed by the player's. Every run uses tier 1 parts (so scores compare across players, whatever tiers they own on the Bench) and `RUN_SEED`, and lasts exactly `windowTicks`; payouts after the window never count. Parts are free in a challenge; the tray is the only limit, and fixed parts can't be moved, deleted or reshaped (the renderer bolts them down with brass rivets). A run can play out live at 1x/2x/4x or **Skip to result**, which steps the rest of the window instantly and gives the identical result. Challenge payouts never reach the Bench's coins.
- **Metrics.** Output = coins earned in the window. Parts = the placed parts priced like the Bench (`base × 1.15^n` per copy), fixed parts excluded. Footprint = cells in the bounding box of the placed parts (0 with none).
- **Stars.** One for meeting the target; then one for Parts ≤ `partsCostMax` and one for Footprint ≤ `footprintMax`, each only on a run that meets the target. `rewards.blueprints[i]` pays for star i+1 the first time it is earned, so replaying a solved challenge pays nothing new. Blueprints have nothing to buy in the demo (Garage parts need none); Clockworks parts will (M5).
- **Records.** The save keeps, per challenge, the best stars, the best Output, Parts and Footprint among runs that met the target (each its own best), the solution that set the best stars, and a draft of the player's parts when they last left, restored on return.
- **The 8 Garage challenges** (`data/challenges/garage-01..08.json`), each introducing one part, then two that combine them: Downhill (Ramp, coins), Gather Round (Funnel, coins), Every Bin Counts (Splitter, all bins), Bounce House (Bumper, combo 3), Toppling (Domino Row, combo 6), Take Turns (Seesaw, all bins), Rush Hour (coins 100), Chain Reaction (combo 12). Every one has a reference solution in `packages/core/test/challenges/solutions.json` that the tests replay for three stars; the star thresholds are those solutions' Parts and Footprint, and an empty tray never meets a target.
- **Histograms.** The result screen shows Output, Parts and Footprint histograms with the player's mark and "better than N%". Until Steam leaderboards arrive (M6, behind the same `ScoreSource` interface in `core/src/challenge/scores.ts`) the crowd is placeholder data: seeded per challenge and metric, scaled from its target and star thresholds, so it never changes between visits.
- **Level editor (dev only).** `npm run dev`, then `/editor.html`: the game's build tools in a sandbox (every Garage part, free, any grid size) where every placed part becomes the challenge's fixed layout, next to a form for the id, title, note, target, window, tray, star thresholds and rewards. Playtest runs it as a real challenge without recording anything; a solve can set the star thresholds. Save writes `data/challenges/<id>.json` through a dev-server endpoint (`tools/level-editor/src/vite-plugin.ts`) in the committed layout, and the playtest solve into the reference solutions; a new id also needs an import in `core/src/challenge/catalog.ts`. The production build has neither the page nor the endpoint.

### Verification

Scores are only trustworthy because the simulation is deterministic. Each leaderboard upload attaches the solution (a compact machine encoding, see data schemas) as UGC/attachment data, so any client can replay it and confirm the score. A score that fails replay is ignored client-side.

### Sharing

- **Machine codes:** any machine exports to a short text string (base64 of the compressed machine JSON) that pastes into Discord or Reddit and imports in one click.
- **GIF / clip export:** one button records the last 6 seconds of run mode to a GIF or MP4, sized for social posts. Auto-trigger an offer to save when a combo hits 10+.
- **Steam Workshop (post-launch):** share Sandbox machines and player-made challenges.

### Built-in clip moments

- Combo escalation: rising pitch, screen shake at 10+, slow-motion on the payout that sets a personal best.
- Duplicator cascades filling the screen with marbles.
- The Grand Contraption run.

## Tech stack and architecture

**TypeScript on the web stack, with a deterministic physics engine, shipped to Steam through Electron.** One codebase gives both the free browser prototype and the Steam build, which matches the launch plan.

| Layer | Choice | Why |
| --- | --- | --- |
| Language / build | TypeScript, Vite | Fast iteration; Claude Code is strong here |
| Physics | `@dimforge/rapier2d-deterministic-compat` | Rapier ships a slower build that guarantees cross-platform deterministic results ([rapier.js](https://github.com/gmh5225/rapier.js)); the `-compat` variant inlines the WASM for easier bundling ([Rapier docs](https://docsearch.algolia.com/mcp/docs/repo/dimforge/rapier.js)) |
| Rendering | PixiJS (WebGL 2D) | Handles thousands of marbles and particles |
| UI | React overlay on top of the canvas | Menus, part tray, tooltips |
| Audio | Howler.js | Pitch-shifted combo sounds |
| Desktop | Electron | Steam on Windows, macOS, Linux |
| Steam | `steamworks-ffi-node` | No native compilation; covers achievements, leaderboards, cloud saves and overlay ([dev.to](https://dev.to/arty_prof/steamworks-ffi-node-a-steamworks-sdk-library-for-javascript-game-frameworks-15h1)). Its author moved off steamworks.js over maintenance and overlay issues |
| Tests | Vitest (unit, replay), Playwright (smoke) | Determinism is tested, not assumed |

&#91;embedded content: architecture · core plus thin layers\]

UI sends commands into the core; the renderer only reads snapshots. Nothing in the core imports Pixi, React, Electron or Steam.

### Determinism rules (non-negotiable)

1. Simulation steps at a fixed 60 Hz, decoupled from the render frame rate. Render interpolates between the last two snapshots.
2. Only the deterministic Rapier build is used, in browser and desktop alike.
3. No `Math.sin`, `Math.cos` or other transcendental functions feeding initial physics state; Rapier's docs warn they differ across platforms ([Rapier docs](https://rapier.rs/docs/user_guides/javascript/determinism)). Parts rotate in 90° steps with exact precomputed values; any other angles come from a lookup table stored in data.
4. All randomness comes from a seeded PRNG (e.g. mulberry32) owned by the simulation, seeded per run.
5. Bodies are created in a stable order (sorted by grid position, then part id).
6. Part behaviors (cooldowns, timers, signals) count in ticks, never in wall-clock milliseconds.
7. CI runs golden replays: saved machines must produce byte-identical results across runs and OSes.

### Swappable physics backend

Rapier is the starting engine, but nothing outside one adapter folder may know that. Swapping engines later (a faster Rapier build, Box2D, or custom grid physics) means writing one new adapter and re-running the golden tests, not touching parts, economy or rendering.

- **`PhysicsBackend` interface** in `core/src/sim/physics/PhysicsBackend.ts` is the only physics API the rest of the core uses. Part behaviors call it; they never call Rapier.
- **Engine-neutral types:** bodies and colliders are referenced by opaque numeric handles; shapes, positions and velocities use the core's own `Vec2` and shape types, converted inside the adapter.
- **Gameplay logic stays above the backend:** payouts, combos, cooldowns, signals and the Duplicator's spawning live in part behaviors, driven by contact events from the backend. Engine-specific features (Rapier's sensors, joints) are wrapped as generic capabilities (`sensor`, `hinge`, `motor`).
- **Lint-enforced boundary:** only `core/src/sim/physics/rapier/` may import `@dimforge/*`.
- **Backend contract tests:** a shared suite every backend must pass (falling body lands, bounce height within tolerance, sensors fire once per entry, hinge limits hold). A new engine is ready when it passes the suite and its own golden replays.
- **Golden replays are per backend:** switching engines regenerates expected hashes once, after a human checks that the reference machines still behave the same way.

### Performance budgets

- 2,000 active marbles at 60 Hz on a mid-range laptop; beyond that, Bins and Furnaces cull aggressively. The Sim caps active marbles at `maxActiveMarbles` in `data/sim.json`.
- **Measured (M2):** the headless benchmark (`npm run perf`, `tools/perf/`) keeps the 2,000-marble cap full and times 300 ticks. In a 4-core cloud container under Node 22 the deterministic Rapier build takes about 7.5–8.5 ms per tick on average, with p95 between 9 and 12.5 ms. The original 8 ms p95 guess would fail on every run, so the CI gate is set in `tools/perf/budget.json` (see its README for the current value and why). The sim alone uses about half a 60 Hz frame at the cap, which leaves room for rendering at 1x; at 2x and 4x with 2,000 marbles the run drops frames rather than ticks (the fixed-step loop caps ticks per frame and the Sim stays exact).
- Particles and coin popups are render-only and never touch the simulation.
- Production lines don't simulate offline or in the background; they use measured coins per minute.

## Project structure and data schemas

**A monorepo where `core` has zero dependencies on rendering or platform code.** Lint rules enforce the boundary.

### Folder layout

```text
rube/
  CLAUDE.md                  # this spec, condensed: pillars, determinism rules, conventions
  package.json               # npm workspaces
  packages/
    core/                    # pure TS, runs in Node and browser
      src/
        sim/                 # world setup, fixed-step loop
          loop.ts            # FixedStepper: frame time -> whole ticks + render alpha
          physics/           # PhysicsBackend interface + contract tests
            rapier/          # the ONLY folder allowed to import Rapier
        edit/                # build-mode commands: placement checks, MachineEditor (undo/redo)
        parts/               # one file per part behavior (ramp.ts, bin.ts, ...)
        economy/             # costs, payouts, combos, patents, offline
        challenge/           # challenge files, targets, stars, records, score histograms
        persistence/         # save format, migrations, machine codec
        rng.ts               # seeded PRNG
        types.ts
      test/
        golden/              # saved machines + expected results
    render/                  # PixiJS renderer, reads snapshots only
    ui/                      # React overlay (tray, menus, HUD) + GameController (input -> core commands)
    app-web/                 # browser entry (itch.io demo)
    app-room/                # experiment: third-person 3D test room (see below)
    app-desktop/             # Electron main + preload + Steam adapter
  data/
    parts/*.json             # one file per part, tuning values
    workshops/*.json         # grid size, goals, unlocks
    challenges/*.json        # puzzle layouts and targets
  tools/
    balance-sim/             # headless scripted-player pacing check
    perf/                    # headless 2,000-marble tick benchmark (npm run perf)
    level-editor/            # dev-only level editor (/editor.html) that saves challenge JSON
```

### Core types

```typescript
// Grid units are integer cells, +y points down. Rotation is 0 | 1 | 2 | 3
// (x 90°, clockwise on screen). Physics uses 1 unit = 1 cell; gravity and
// other world constants live in data/sim.json.
type PartId = string;            // "ramp", "bin", ...

interface PartDef {
  id: PartId;
  name: string;
  workshop: 1 | 2 | 3 | 4 | 5;
  footprint: { w: number; h: number };
  baseCost: number;
  tiers: [TierStats, TierStats, TierStats];  // per-tier tuning, e.g. { payout: 3 }
  stats: Record<string, number>;             // tier-independent tuning (geometry, friction)
  blueprintRequired: boolean;
}

interface PlacedPart {
  part: PartId;
  x: number; y: number;          // grid cell of the footprint's top-left
  rot: 0 | 1 | 2 | 3;
  config?: Record<string, number | string>;   // e.g. ramp length/flip, splitter pattern
}

interface Machine {
  version: 1;
  grid: { w: number; h: number };
  parts: PlacedPart[];
  wires?: { from: number; to: number }[];     // indexes into parts
}

interface RunResult {
  ticks: number;
  coins: number;
  maxCombo: number;
  payouts: number;
  hash: string;                  // hash of final body states, for determinism tests
}

// The core's public API: everything else talks through this.
interface Sim {
  // Async because the physics engine loads its WASM on first use. Validates the
  // machine (grid bounds, overlaps, one Source) and throws on bad input.
  // options.maxSources (default 1) lets benchmarks and test rigs load several Sources.
  load(machine: Machine, seed: number, options?: { tiers?: Partial<Record<PartId, 1 | 2 | 3>>; maxSources?: number }): Promise<void>;
  step(): void;                  // exactly one 1/60 s tick
  snapshot(): Snapshot;          // tick, coins, marble positions, moving part poses (M3: bodies)
  drainEvents(): SimEvent[];     // spawn, payout (with combo step and multiplier), lost
  result(): RunResult;
  dispose(): void;
}
```

```typescript
// core/src/sim/physics/PhysicsBackend.ts
type BodyHandle = number;
type ColliderHandle = number;

interface Vec2 { x: number; y: number }

type ShapeDef =
  | { kind: "circle"; radius: number }
  | { kind: "box"; halfW: number; halfH: number }
  | { kind: "polygon"; points: Vec2[] };   // convex, precomputed in data

interface BodyDef {
  type: "static" | "dynamic" | "kinematic";
  position: Vec2;
  rotationQuarter: 0 | 1 | 2 | 3;          // no free angles; adapters rotate geometry exactly
  shapes: { shape: ShapeDef; offset?: Vec2; friction: number; restitution: number; sensor?: boolean }[];
  userData: number;                        // index of the owning part or marble
}

interface ContactEvent { a: ColliderHandle; b: ColliderHandle; started: boolean }

interface PhysicsBackend {
  readonly name: string;                   // "rapier-deterministic"
  init(gravity: Vec2): Promise<void>;
  createBody(def: BodyDef): BodyHandle;    // handles: 1, 2, 3, ... never reused
  colliders(h: BodyHandle): readonly ColliderHandle[];  // same order as def.shapes
  removeBody(h: BodyHandle): void;
  setVelocity(h: BodyHandle, v: Vec2): void;
  applyImpulse(h: BodyHandle, impulse: Vec2): void;
  setKinematicTarget(h: BodyHandle, pos: Vec2, angle: number): void;
  addHinge(a: BodyHandle, b: BodyHandle, anchor: Vec2, limits?: [number, number]): number; // before first step
  step(dt: number): void;                  // always 1/60
  drainContacts(): ContactEvent[];         // a < b, stably sorted by (a, b); removed bodies dropped
  readBodies(out: Float64Array): number;   // x, y, angle, vx, vy per body in handle order; returns body count
  dispose(): void;
}
```

### Challenge file example

As built (M4), `data/challenges/garage-03.json`:

```json
{
  "id": "garage-03",
  "workshop": 1,
  "title": "Every Bin Counts",
  "note": "A fair machine feeds every mouth at the table. — Lady H. Fairweather",
  "grid": { "w": 12, "h": 10 },
  "fixed": [
    {"part": "source", "x": 5, "y": 0, "rot": 0},
    {"part": "bin", "x": 2, "y": 9, "rot": 0},
    {"part": "bin", "x": 8, "y": 9, "rot": 0}
  ],
  "tray": { "splitter": 1, "ramp": 2 },
  "target": { "type": "allBinsHit", "windowTicks": 1800 },
  "stars": { "partsCostMax": 40, "footprintMax": 1 },
  "rewards": { "blueprints": [1, 1, 1] }
}
```

`target` is one of `{ "type": "coinsInWindow", "coins", "windowTicks" }`, `{ "type": "allBinsHit", "windowTicks" }` (every Bin in the machine, fixed or placed, pays at least once) or `{ "type": "comboAtLeast", "combo", "windowTicks" }`. `fixed` must include exactly one Source; `tray` gives the most copies of each part the player may place; `note` is an optional handwritten line. `parseChallengeDef` (`core/src/challenge/challenge.ts`) refuses a file that breaks any of this, with the reason.

### Save format

- One JSON document with a `saveVersion` number and a migrations list in `persistence/migrations.ts`.
- Contents: currencies, unlocks, tiers, patents, workshop progress, challenge best scores, production lines (machine + measured coins per minute), settings, `lastSeenAt` timestamp.
- Web: IndexedDB. Desktop: local file plus Steam Cloud.
- Machine codes: `RUBE1:` + base64url(deflate(JSON)). Version prefix allows format changes.
- **As built (M3).** Core owns the format (`persistence/save.ts`, `migrations.ts`, `codec.ts`); storage is outside core (`packages/app-web/src/save-store.ts`, one IndexedDB document). `SaveData` is `{ saveVersion, currencies: { blueprints, patents }, unlocks, tiers, patents, current, workshops: { <id>: { coins, delivered, expansions, machine, earned, bestCombo, runTicks, completed } }, challenges, productionLines, settings: { sound, volume }, lastSeenAt }`; coins are per workshop because they reset per workshop. `readSave` runs migrations (`MIGRATIONS[i]` upgrades version i+1 to i+2; a save from a newer build is refused, never overwritten) and then repairs any damaged field to its default rather than failing. The web game saves at most every 2 s while things change, and immediately when the tab hides or closes. Machine code JSON is compact: `{ "g": [w, h], "p": [[part, x, y, rot, config?], …], "t": { part: tier } }`, deflated with fflate (identical bytes everywhere, so a machine always gets the same code). Tiers ride along so a pasted code replays to the same RunResult; every run uses `RUN_SEED` (1). Importing a code replaces the machine as one undoable edit, pays for its parts, and refuses machines wider than the player's Bench.
- **As built (M4).** Still save format 1: the new fields are additive and `readSave` fills them in. `challenges` is `{ <id>: { stars, output, parts, footprint, solution?, draft? } }` (records for unknown ids, bad numbers and malformed parts are dropped or repaired), and `settings` is `{ sound, volume, defaultSpeed, showHelp }`. Blueprints from challenges land in `currencies.blueprints`.

## Build plan for Claude Code

**Nine milestones, core first, so the hardest risk (deterministic physics) is proven before any art or UI.** Milestone 4 produces the free browser demo (Garage only) for itch.io and r/incremental\_games feedback. Paste each prompt into Claude Code in order, from the repo root, after committing the previous milestone.

**Before milestone 0:** save this document as `docs/SPEC.md` in an empty folder (export it as Markdown).

### M0. Scaffold and CLAUDE.md

```text
Read docs/SPEC.md. Set up the monorepo exactly as in "Folder layout" using npm workspaces, TypeScript (strict), Vite, Vitest and ESLint. Add an ESLint rule that forbids packages/core from importing pixi.js, react, electron or any steamworks package, and a second rule that forbids any file outside packages/core/src/sim/physics/rapier/ from importing @dimforge packages. Write a CLAUDE.md at the root (under 150 lines) that condenses the design pillars, the determinism rules, the folder boundaries and the commands to build and test. Add a GitHub Actions workflow that runs lint and tests on Windows, macOS and Linux.
```

Done when: `npm test` passes on an empty test, CI is green on all three OSes, and an import of pixi.js inside core fails lint.

### M1. Deterministic simulation core

```text
Implement the PhysicsBackend interface exactly as in docs/SPEC.md, then a RapierBackend adapter in packages/core/src/sim/physics/rapier/ using @dimforge/rapier2d-deterministic-compat, plus the shared backend contract test suite. Then implement the Sim interface in packages/core on top of PhysicsBackend only; Sim and part behaviors must never import Rapier. Fixed 60 Hz step, seeded PRNG (mulberry32), bodies created in stable sorted order, all timers in ticks. Implement three parts only: Marble Source, Ramp, Bin, reading their stats from data/parts/*.json. Bins pay out and remove marbles and emit payout events. Add a RunResult hash of all body positions and velocities. Write golden tests: 5 hand-made machines, run 1,800 ticks each, assert hashes and coin totals match committed expected values. No rendering.
```

Done when: golden tests pass identically on all three CI runners, and the same machine run twice in one process gives the same hash.

### M2. Renderer and build mode

```text
Create packages/render (PixiJS) and packages/ui (React overlay) and wire them in packages/app-web. Renderer draws the grid, parts and marbles from Sim snapshots, interpolating between the last two ticks. Build mode: part tray, click to place, R to rotate, drag to move, right-click to delete, Ctrl+Z / Ctrl+Y undo and redo, ghost preview, invalid placement in red. Run mode: play, pause, 1x / 2x / 4x speed, step one tick. Load every sprite through assets/manifest.json (part id and tier to sprite layers, anchors, draw order) as described under Art direction; draw flat shapes in the spec's palette for any part with no sprite yet. Rotate gear, fan and pendulum layers in code. UI panels use the parchment and brass palette, never dark blue.
```

Done when: a player can build a working Source → Ramp → Bin machine in the browser in under 30 seconds and watch coins tick up.

Built as: `@rube/render` (`MachineRenderer`, Pixi v8), `@rube/ui` (`GameController` plus the React `Overlay`), wired in `packages/app-web/src/main.ts`. Build-mode editing lives in core (`edit/editor.ts`) so it is unit tested and shared with the future desktop app. The grid size and tray come from `data/workshops/garage.json`. `npm run e2e` (Playwright, also in CI) builds the machine with the mouse and keyboard and checks that coins arrive; coins are a running total for the session until M3 adds the economy and saving.

### Art track (in parallel with M1–M3)

Not a Claude Code task: generate the Garage sprite set with the locked style prompt, clean it up, and drop it into `assets/garage/`. Then ask Claude Code to register the files in the manifest:

```text
Register every PNG in assets/garage/ in assets/manifest.json following the Art direction spec. Infer part id and tier from file names (e.g. bumper_t2_base.png, bumper_t2_ring.png), set anchors to the footprint's top-left, and list any part in data/parts/ that still has no sprite.
```

Done when: the Garage renders fully in the steampunk style with no placeholder shapes.

### M3. Garage economy, combos and saving

```text
Implement the remaining Garage parts (Funnel, Bumper, Splitter, Domino Row, Seesaw), the payout rule with combos, part cost scaling, tiers, grid expansion, and refunds exactly as specified in docs/SPEC.md. Add the save system (IndexedDB on web, versioned, with migrations) and the machine-code import/export. Add floating coin popups and combo pitch escalation (Howler.js, placeholder sounds). Add the Garage delivery goal and a completion screen.
```

Done when: Garage is playable start to finish in 30–60 minutes, saves survive a reload, and a machine code round-trips to an identical RunResult hash.

Built as: the five parts in `core/src/parts/` (see "Garage part behaviors"), with `PartContext` grown to kinematic bodies, marble state and velocity, non-removing payouts, combo chains and triggers. The payout rule is in the Sim (`economy/combo.ts`); prices, workshop progress, delivery and grid expansion are pure functions in `core/src/economy/` over a plain `WorkshopState`, so the save is that state. `MachineEditor` takes a guard, so every edit, undo and redo is paid for. Golden replays 06–10 cover the new parts (the M1 five are unchanged). Coin popups grow and fan out with the combo step; payout sounds are a synthesised placeholder "clink" in Howler, a semitone higher per combo step (`packages/ui/src/audio.ts`). Delivering the goal opens the completion screen. `npm run e2e` also checks the starting coins and prices, the machine code dialog, and that the save survives a reload; core tests round-trip every golden machine through a code to an identical RunResult. Issue #10's dev machine viewer is `packages/app-web/viewer.html` (`npm run dev`, then `/viewer.html`): paste a code or pick a golden fixture, run with play, pause, step and 1x/2x/4x, and read the tick, coins and live hash against the committed one; the production build leaves it out. Pacing: see "Garage pacing (M3)".

### M4. Challenges, scoring and the browser demo

```text
Build the challenge system from data/challenges/*.json: fixed parts, limited tray, target types (coinsInWindow, allBinsHit, comboAtLeast), star ratings, blueprint rewards. Add a dev-only level editor mode that saves challenge JSON. Write the 8 Garage challenges. Show local score histograms using placeholder data. Produce a production web build with a title screen, settings and a 'Wishlist on Steam' link placeholder.
```

Done when: the web build runs from a static folder and a new player can finish the Garage and all 8 challenges. This is the itch.io demo.

Built as: the challenge system in `core/src/challenge/` (see "Scoring and sharing", As built (M4)), the eight challenge files, challenge mode in the `GameController` (a challenge is a second context beside the Bench, with its own editor rules and a scored run), the title screen, settings, challenge list and results in `@rube/ui`, and the level editor in `tools/level-editor` (served by `npm run dev` at `/editor.html`). `npm run e2e` now serves the production build from a plain static file server under a sub-path (as itch.io does), checks the title screen, settings and Steam link, solves challenge 1 with the mouse and the other seven through the same commands, and checks stars and blueprints survive a reload. To ship the demo, zip `packages/app-web/dist/` (after `npm run build`) and upload it to itch.io as an HTML game.

### M5. Workshops 2–3 and balance tooling

```text
Add Clockworks and Foundry parts and their 16 challenges per docs/SPEC.md. Add patents and workshop transitions. Build tools/balance-sim: a headless script that plays each workshop with a scripted build order and reports time to each purchase; fail if any gap exceeds the pacing guardrails. Add production lines with offline earnings.
```

Done when: balance-sim passes for workshops 1–3 and offline earnings match the formula in tests.

### M6. Desktop build and Steam

```text
Create packages/app-desktop with Electron, loading the same web build. Add a Steam adapter using steamworks-ffi-node behind a PlatformServices interface (achievements, leaderboards, cloud save, overlay); the web build uses a no-op implementation. Upload challenge scores to one leaderboard per metric with the machine code attached, and verify downloaded scores by replay. Package for Windows, macOS and Linux with electron-builder.
```

Done when: builds launch on all three OSes, achievements unlock with the Steam test app id, and a tampered score fails replay verification.

### M7. Juice and sharing

```text
Add particle bursts, screen shake on 10+ combos, slow motion on personal-best payouts, and a 6-second clip recorder exporting GIF and MP4. Keep all effects render-only; add a test proving effects on/off gives the same RunResult hash.
```

Done when: a 10+ combo offers a clip save and the hash test passes.

### M8. Workshops 4–5, finale and post-game

```text
Add Observatory and Power Plant parts (including signals and wires), their challenges, the Grand Contraption finale with a camera that follows one marble through the full run, credits, then Overtime, Daily Machine (date-seeded) and Sandbox modes.
```

Done when: a full playthrough takes 6–10 hours in playtests and the finale run never breaks across 100 seeded replays.

### Working tips for Claude Code

- One milestone per session; commit before starting the next.
- Ask it to write the tests first for any core change, and to run the golden replays after every physics change.
- Keep docs/SPEC.md as the source of truth: when a design decision changes, update the spec in the same commit.

## Experiment: third-person test room

**A test of whether building by hand in third person is fun, before choosing an engine or changing the game.** `packages/app-room` is a separate page; the 2D game, its demo build and its saves are untouched. Nothing else in this spec assumes third person until the test is judged.

- **Same game underneath.** The room drives the same core, economy and `GameController` as the 2D game. `MachineView` implements the `GameView` interface with Three.js, extruding each part from the collider shapes core reports, so a machine gives the identical result in both. The machine stays flat on its frame; only the room around it is 3D.
- **The room.** A 16×12 frame on the wall at 0.45 m per cell, a lever (start and stop), a workbench (tiers and wider frame), a hopper that delivers coins to a stand-in Grand Contraption, and a catwalk. All art is simple shapes made in code.
- **Controls.** WASD walks, Shift runs, Space jumps, the mouse looks and aims. 1–8 hold a part, click places it centred on the crosshair, holding click moves a part, right-click removes, R turns, F mirrors, P changes a splitter's pattern, the wheel sets ramp length (otherwise camera distance), Q puts the part away, Z undoes and Shift+Z redoes. E uses what is nearby, G works the lever from anywhere, V rides a marble, 1–3 set the speed while running, Esc frees the mouse.
- **Differences from the Garage.** It starts with 400 coins instead of 30, so every part can be tried within minutes, and has no challenges. Its save is its own (`localStorage`, `rube-test-room`).
- **Then decide:** keep third person in Three.js and rewrite this spec around it, move to Unreal with the room as the blueprint, or stay 2D and delete the package.

Run it with `npm run dev -w @rube/app-room`; GitHub Pages serves it at `room/` beside the game.

## Decisions and open questions

| Topic | Decision | Date |
| --- | --- | --- |
| Art | AI-generated for the prototype; steampunk inventors with a Factorio-style industrial feel. Replace the most visible assets before Next Fest. | Dec 8, 2026 |
| Theme | Eccentric inventors' society, kept | Dec 8, 2026 |
| Physics | Start with Rapier's deterministic build behind a swappable PhysicsBackend; optimize or swap engines later | Dec 8, 2026 |
| Price | $5.99, no microtransactions | Dec 8, 2026 |
| Third person | Test it in a small Three.js room on the current core before choosing an engine | Dec 22, 2026 |

Still open, deferred until after the demo:

- [ ] **Twitch integration:** chat drops marbles into a streamer's machine?
- [ ] **Steam Deck:** controller building from day one, or post-launch?

## Sources

- [Rapier docs: JavaScript determinism](https://rapier.rs/docs/user_guides/javascript/determinism)
- [rapier.js README: package variants](https://github.com/gmh5225/rapier.js)
- [Rapier.js package overview](https://docsearch.algolia.com/mcp/docs/repo/dimforge/rapier.js)
- [steamworks-ffi-node introduction (dev.to)](https://dev.to/arty_prof/steamworks-ffi-node-a-steamworks-sdk-library-for-javascript-game-frameworks-15h1)
- Market research behind the concept: Incremental Games: What Players Want (Dev Brief), earlier doc
