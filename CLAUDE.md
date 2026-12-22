# Rube

Puzzle-automation incremental: build grid-snapped chain-reaction machines that turn
marbles into coins, then spend coins on parts for bigger machines. Premium PC game
(Steam via Electron) plus a browser demo.

**`docs/SPEC.md` is the source of truth.** When a design decision changes, update the
spec in the same commit. Build one milestone ("Build plan" in the spec) per session and
commit before starting the next.

## Design pillars

1. **The machine is the number.** All growth is visible: more marbles, longer chains,
   bigger payouts. No hidden dashboard multipliers.
2. **Clever beats grindy.** A smarter machine always out-earns waiting. Idle income only
   comes from machines the player built.
3. **Watchable in 5 seconds.** Any running machine should make a good GIF.
4. **Finishable.** One goal (power the Grand Contraption) in 6–10 hours. Post-game optional.
5. **Deterministic and fair.** The same machine gives the same result on every computer.

Not a dashboard of upgrade buttons, not timed, not a free-physics sandbox: parts snap to
a grid and behave predictably on purpose.

## Determinism rules (non-negotiable)

1. The sim steps at a fixed 60 Hz, decoupled from rendering. Render interpolates between
   the last two snapshots.
2. Only the deterministic Rapier build (`@dimforge/rapier2d-deterministic-compat`), in
   browser and desktop alike.
3. No `Math.sin`/`cos`/other transcendental functions feeding physics state. Parts rotate
   in 90° steps (`rot: 0|1|2|3`) with exact precomputed values; other angles come from a
   lookup table in data.
4. All randomness comes from the seeded PRNG in `packages/core/src/rng.ts` (mulberry32),
   seeded per run. Never `Math.random`.
5. Bodies are created in a stable order: sorted by grid position, then part id.
6. Cooldowns, timers and signals count **ticks**, never wall-clock milliseconds.
7. Golden replays in CI: saved machines must give byte-identical results across runs and OSes.

Particles, popups, screen shake and other juice are render-only and never touch the sim.

## Architecture and folder boundaries

```text
packages/
  core/          pure TS, runs in Node and browser; the Sim API
    src/sim/                 world setup, fixed-step loop
    src/sim/physics/         PhysicsBackend interface + contract tests
    src/sim/physics/rapier/  the ONLY folder allowed to import @dimforge/*
    src/sim/loop.ts          FixedStepper: frame time -> whole ticks + render alpha
    src/edit/                build-mode commands: placement checks, MachineEditor (undo/redo)
    src/parts/               one file per part behavior
    src/economy/             costs, payouts, combos, patents, offline
    src/challenge/           challenge files, targets, stars, records, score histograms
    src/persistence/         save format, migrations, machine codec
    src/rng.ts, src/types.ts
    test/golden/             saved machines + expected results
  render/        PixiJS renderer; reads Sim snapshots only
  ui/            React overlay (tray, menus, HUD) + GameController (input -> core commands)
  app-web/       browser entry (Vite)
  app-room/      experiment: third-person 3D test room (Three.js) on the same core and GameController
  app-desktop/   Electron main + preload + Steam adapter
data/            parts/, workshops/, challenges/ JSON (all tuning lives here)
tools/           balance-sim/, level-editor/ (dev-only, /editor.html), perf/
assets/          sprites + manifest.json (schema: packages/render/src/manifest.ts)
```

- UI sends commands into core; the renderer only reads snapshots.
- **Core imports nothing from Pixi, React, Electron, Steam or our render/ui/app
  packages.** Part behaviors talk to physics only through `PhysicsBackend` (opaque
  numeric handles, core's own `Vec2` and shape types). Engine features are wrapped as
  generic capabilities (`sensor`, `hinge`, `motor`).
- Gameplay logic (payouts, combos, cooldowns, signals, spawning) lives in part behaviors,
  driven by backend contact events, never inside the physics adapter.
- Tuning values (costs, stats, goals) live in `data/*.json`, not in code.
- Art loads through `assets/manifest.json`; missing art falls back to flat shapes.

### Lint-enforced rules (`eslint.config.js`)

| Rule | Scope |
| --- | --- |
| No `pixi.js`, `@pixi/*`, `react`, `react-dom`, `electron`, `*steamworks*`, `@rube/render`/`ui`/`app-*` imports | `packages/core/**` |
| No `@dimforge/*` imports | everywhere except `packages/core/src/sim/physics/rapier/` |
| No `Math.random`, `Date.now`, `new Date()`, `performance.now`, Math trig/exp/log/pow | `packages/core/src/**` |

`test/lint-boundaries.test.ts` proves each rule fires. Do not disable these rules
with inline comments; change the design instead.

## Commands

Node 22.12+ (see `.nvmrc`), npm workspaces. Run from the repo root.

| Command | What it does |
| --- | --- |
| `npm install` | Install all workspaces |
| `npm run lint` | ESLint over the whole repo |
| `npm run typecheck` | `tsc` (strict) for the root and every workspace |
| `npm test` | Vitest, all packages (`npm run test:watch` to watch) |
| `npm run build` | Build every workspace that has a build (app-web via Vite) |
| `npm run dev` | Vite dev server for `packages/app-web` |
| `npm run check` | lint + typecheck + test, run before every commit |
| `npm run perf` | Headless 2,000-marble tick benchmark; fails over the p95 budget in `tools/perf/budget.json` |
| `npm run e2e` | Browser smoke test (Playwright) on the production build from a static folder: title screen and settings, build Source → Ramp → Bin, run, see coins, export a code, reload and keep the save, solve all 8 challenges for 3 stars. Needs `npm run build` first |
| `npm run e2e:room` | Browser test of the third-person test room (walk, aim, build, run, ride, save). Needs `npm run build -w @rube/app-room` first |
| `npm run balance:garage` | Scripted-player Garage pacing estimate (rerun after changing prices in `data/`) |

The dev machine viewer (paste a machine code or pick a golden replay, watch it run, compare hashes) is at
`/viewer.html` under `npm run dev`, and the level editor (build a challenge's fixed layout, playtest, save
`data/challenges/<id>.json`) at `/editor.html`; neither is in the production build. Every challenge needs a
3-star reference solution in `packages/core/test/challenges/solutions.json` (the editor saves its playtest
solve there) and an import in `core/src/challenge/catalog.ts`.

Tests live in `packages/*/test/**/*.test.ts` (or next to source as `*.test.ts`) and
`test/` at the root.

## Conventions

- TypeScript strict, including `noUncheckedIndexedAccess` and
  `exactOptionalPropertyTypes`. ESM only. Use `import type` for type-only imports.
- Workspace packages are named `@rube/<folder>` and export TS source directly.
- Write tests first for any core change; run golden replays after any physics change.
  Regenerating golden hashes needs a human to confirm the machines still behave the same:
  `RUBE_UPDATE_GOLDEN=1 npx vitest run packages/core/test/golden`.
- New physics engines must pass `describeBackendContract` (`core/src/sim/physics/backend-contract.ts`).
- Grid units are integer cells; rotation is quarter turns. Sim time is ticks (60/s).
- UI palette: brass #B08D57, copper #B87333, soot #2B2622, parchment #E8DCC2,
  verdigris #4F8A7B, gold #F2C14E, signal red #C0392B. Never a dark-blue dashboard look.

## CI

- `.github/workflows/ci.yml`: lint, typecheck, test and build on Ubuntu, Windows and macOS; plus the
  perf benchmark and the browser smoke test on Ubuntu.
- `.github/workflows/pages.yml`: deploys the web build to GitHub Pages (main at the site
  root, each PR at `/pr-preview/pr-<n>/`), with the third-person test room at `room/` under each.
