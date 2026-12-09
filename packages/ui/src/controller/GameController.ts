// Turns player input into core commands. Build mode edits the machine through
// MachineEditor (with undo/redo); run mode drives a Sim at a fixed 60 Hz with
// FixedStepper and hands snapshots to the view. Input arrives already in grid
// cells, so this class has no DOM or Pixi dependency and is tested headless.
//
// The same build/run tools work in three places (a "context"):
// - the Bench: the workshop's free-build grid, where every edit is paid for
//   from its coins and payouts are banked as they land;
// - a challenge: a fixed layout and a limited tray, parts are free, every run
//   lasts the challenge's window at tier 1 and ends with a scored result;
// - design: the dev level editor's sandbox (every Garage part, free, no limit).
import {
  ChallengeTracker,
  FixedStepper,
  MachineEditor,
  RUN_SEED,
  applyEdit,
  buyExpansion,
  buyTier,
  canFlip,
  canRotate,
  challengeDef,
  challengeEditProblem,
  challengeMachine,
  createSim,
  describeTarget,
  decodeMachine,
  defaultConfig,
  deliver,
  earn,
  editProblem,
  encodeMachine,
  expansionCost,
  newSave,
  nextPartCost,
  nextTierCost,
  partAt,
  partBounds,
  partDef,
  playerParts,
  tallyPayouts,
  recordRun,
  spendable,
  trayLeft,
  workshopChallenges,
  workshopDef,
  SPLITTER_PATTERNS,
} from "@rube/core";
import type {
  BackendFactory,
  ChallengeBest,
  ChallengeDef,
  ChallengeResult,
  EditGuard,
  Machine,
  PartId,
  PlacedPart,
  RecordedRun,
  Rot,
  SaveData,
  PartTally,
  Settings,
  Sim,
  Snapshot,
  Tiers,
  WorkshopDef,
  WorkshopState,
} from "@rube/core";
import { createStore } from "../store.js";
import type { Store } from "../store.js";

/** What the controller needs from a renderer. MachineRenderer implements it. */
export interface GameView {
  setMachine(machine: Machine): void;
  setTiers(tiers: Tiers): void;
  setGhost(ghost: { part: PlacedPart; valid: boolean } | null): void;
  setHighlight(index: number): void;
  setHidden(index: number): void;
  setGuides(on: boolean): void;
  /** The first `count` parts are fixed (a challenge's layout); the view marks them. */
  setFixed?(count: number): void;
  setSnapshots(prev: Snapshot | null, curr: Snapshot | null): void;
  /** A payout landed: `combo` is the chain's step, `multiplier` what that step applied. */
  payout(partIndex: number, amount: number, combo: number, multiplier: number): void;
  clearPopups(): void;
  render(alpha: number, animDt: number, dt: number): void;
}

/** Sound hooks (Howler in the browser; nothing in tests). */
export interface GameAudio {
  payout(combo: number): void;
  setEnabled(on: boolean): void;
  setVolume?(volume: number): void;
}

export interface Tool {
  part: PartId;
  rot: Rot;
  config: Record<string, number>;
}

export type Speed = 1 | 2 | 4;
export const SPEEDS: readonly Speed[] = [1, 2, 4];

/** What fills the screen: the title, the Bench, the challenge list, a challenge, or the level editor's sandbox. */
export type Screen = "title" | "bench" | "challenges" | "challenge" | "design";

/** The challenge on screen, for the HUD. */
export interface ChallengeView {
  id: string;
  title: string;
  note: string | null;
  goal: string;
  windowTicks: number;
  /** Position in the workshop's list (1-based) and the list's length. */
  number: number;
  count: number;
  /** Progress of the current run toward the target. */
  value: number;
  target: number;
  met: boolean;
  /** Opened from the level editor: results aren't recorded. */
  playtest: boolean;
}

/** A finished challenge run, for the results screen. */
export interface ResultView extends ChallengeResult {
  challenge: string;
  blueprints: number;
  improved: RecordedRun["improved"];
  best: ChallengeBest;
  /** The player's parts in this run (the level editor keeps a playtest solve). */
  solution: PlacedPart[];
}

export interface GameState {
  screen: Screen;
  mode: "build" | "run";
  loading: boolean;
  paused: boolean;
  speed: Speed;
  tool: Tool | null;
  selected: number;
  /** Why the ghost is red, or why the last command was refused. */
  problem: string | null;
  /** A short confirmation (e.g. "Machine code copied"). */
  notice: string | null;
  canUndo: boolean;
  canRedo: boolean;
  hasSource: boolean;
  partCount: number;
  /** Coins in hand (payouts land here as they happen; may be fractional). */
  coins: number;
  /** Coins earned by the run in progress. */
  runCoins: number;
  /** Longest combo of the run in progress. */
  runCombo: number;
  /**
   * Where the current (or last) run's coins came from, per part type, most
   * coins first. Kept after the run stops so build mode can show it.
   */
  runTally: PartTally[];
  tick: number;
  marbles: number;
  /** Price of the next copy of each tray part. */
  costs: Record<PartId, number>;
  tiers: Tiers;
  /** Price of each tray part's next tier, or null at tier 3. */
  tierPrices: Record<PartId, number | null>;
  /** Price of the next grid expansion, or null at the limit. */
  expandPrice: number | null;
  grid: { w: number; h: number };
  delivered: number;
  goal: number;
  completed: boolean;
  /** The completion screen is open. */
  celebrating: boolean;
  earned: number;
  bestCombo: number;
  runTicks: number;
  sound: boolean;
  settings: Settings;
  /** Part ids in the tray, in key order (1, 2, 3, ...). */
  tray: PartId[];
  /** Copies left of each tray part in a challenge; null elsewhere (no limit). */
  trayLeft: Record<PartId, number> | null;
  /** How many leading parts can't be edited (a challenge's fixed layout). */
  fixedCount: number;
  challenge: ChallengeView | null;
  result: ResultView | null;
  blueprints: number;
  /** Best record per challenge id. */
  records: Record<string, ChallengeBest>;
}

export interface GameOptions {
  makeBackend: BackendFactory;
  /** The player's save; a fresh one if omitted. */
  save?: SaveData;
  audio?: GameAudio;
  seed?: number;
  /** Where to start (default the Bench; the web app starts on the title). */
  screen?: "title" | "bench" | "design";
}

type Context = { kind: "bench" } | { kind: "challenge"; def: ChallengeDef; playtest: boolean; tracker: ChallengeTracker | null } | { kind: "design" };

interface Drag {
  index: number;
  grabX: number;
  grabY: number;
  x: number;
  y: number;
  moved: boolean;
}

export interface Mods {
  ctrl?: boolean;
  shift?: boolean;
}

/** A fresh tool for a tray part, with the part's default config. */
export function defaultTool(part: PartId): Tool {
  return { part, rot: 0, config: defaultConfig(part) };
}

function toolPart(tool: Tool, x: number, y: number): PlacedPart {
  const p: PlacedPart = { part: tool.part, x, y, rot: tool.rot };
  if (Object.keys(tool.config).length) p.config = { ...tool.config };
  return p;
}

function hasConfig(part: PartId, key: string): boolean {
  return key in defaultConfig(part);
}

export class GameController {
  readonly store: Store<GameState>;
  readonly workshop: WorkshopDef;
  private ed: MachineEditor;
  private ctx: Context = { kind: "bench" };
  /** The level editor's sandbox machine, kept while it playtests. */
  private designMachine: Machine | null = null;
  private view: GameView | null = null;
  private readonly makeBackend: BackendFactory;
  private readonly seed: number;
  private readonly audio: GameAudio | null;
  private readonly stepper = new FixedStepper();
  private save: SaveData;
  private ws: WorkshopState;
  private tiers: Tiers;
  private sim: Sim | null = null;
  /** Coins per part type for the run in progress (or the last one). */
  private readonly tally = new Map<PartId, PartTally>();
  private runId = 0;
  private prev: Snapshot | null = null;
  private curr: Snapshot | null = null;
  private hover: { x: number; y: number } | null = null;
  private drag: Drag | null = null;

  constructor(options: GameOptions) {
    this.save = structuredClone(options.save ?? newSave());
    this.workshop = workshopDef(this.save.current);
    const ws = this.save.workshops[this.workshop.id];
    if (!ws) throw new Error(`Save has no progress for ${this.workshop.id}`);
    this.ws = ws;
    this.tiers = { ...this.save.tiers };
    this.makeBackend = options.makeBackend;
    this.seed = options.seed ?? RUN_SEED;
    this.audio = options.audio ?? null;
    this.audio?.setEnabled(this.save.settings.sound);
    this.ed = this.newEditor(this.ws.machine, (_prev, next) => editProblem(this.ws, next));
    this.store = createStore<GameState>({
      screen: options.screen === "title" ? "title" : "bench",
      mode: "build",
      loading: false,
      paused: false,
      speed: 1,
      tool: null,
      selected: -1,
      problem: null,
      notice: null,
      canUndo: false,
      canRedo: false,
      hasSource: false,
      partCount: 0,
      coins: 0,
      runCoins: 0,
      runCombo: 0,
      runTally: [],
      tick: 0,
      marbles: 0,
      costs: {},
      tiers: {},
      tierPrices: {},
      expandPrice: null,
      grid: this.ws.machine.grid,
      delivered: 0,
      goal: this.workshop.deliveryGoal,
      completed: false,
      celebrating: false,
      earned: 0,
      bestCombo: 0,
      runTicks: 0,
      sound: this.save.settings.sound,
      settings: { ...this.save.settings },
      tray: [...this.workshop.tray],
      trayLeft: null,
      fixedCount: 0,
      challenge: null,
      result: null,
      blueprints: this.save.currencies.blueprints,
      records: { ...this.save.challenges },
    });
    this.audio?.setVolume?.(this.save.settings.volume);
    if (options.screen === "design") this.enterDesign(null);
    this.onMachineChanged();
  }

  private newEditor(machine: Machine, guard: EditGuard): MachineEditor {
    const ed = new MachineEditor(machine, guard);
    ed.subscribe(() => {
      if (ed !== this.ed) return;
      if (this.ctx.kind === "bench") this.ws = applyEdit(this.ws, ed.machine);
      this.onMachineChanged();
    });
    return ed;
  }

  /** The build-mode editor for the machine on screen. */
  get editor(): MachineEditor {
    return this.ed;
  }

  /** Part ids in the tray, in key order. */
  get tray(): readonly PartId[] {
    return this.state.tray;
  }

  get state(): GameState {
    return this.store.get();
  }

  get machine(): Machine {
    return this.editor.machine;
  }

  /** The player's progress as a save document (the app stamps lastSeenAt and stores it). */
  toSave(): SaveData {
    this.keepDraft();
    return {
      ...structuredClone(this.save),
      tiers: { ...this.tiers },
      workshops: { ...this.save.workshops, [this.workshop.id]: structuredClone(this.ws) },
      settings: { ...this.state.settings, sound: this.state.sound },
    };
  }

  /** Remembers the player's parts in the open challenge, so it reopens as they left it. */
  private keepDraft(): void {
    const ctx = this.ctx;
    if (ctx.kind !== "challenge" || ctx.playtest) return;
    const prev = this.save.challenges[ctx.def.id];
    const draft = playerParts(ctx.def, this.machine);
    this.save.challenges[ctx.def.id] = { ...(prev ?? { stars: 0, output: 0, parts: 0, footprint: 0 }), draft: structuredClone(draft) };
  }

  attach(view: GameView): void {
    this.view = view;
    view.setTiers(this.ctx.kind === "bench" ? this.tiers : {});
    view.setFixed?.(this.state.fixedCount);
    view.setMachine(this.machine);
    view.setGuides(this.state.mode === "build");
    this.refreshGhost();
  }

  // -------------------------------------------------------------- economy

  /** Mirrors the wallet, prices and goal into the store. */
  private syncEconomy(): void {
    const costs: Record<PartId, number> = {};
    const tierPrices: Record<PartId, number | null> = {};
    const bench = this.ctx.kind === "bench";
    for (const id of this.tray) {
      costs[id] = bench ? nextPartCost(this.machine, id) : 0;
      tierPrices[id] = bench ? nextTierCost(id, this.tiers[id] ?? 1) : null;
    }
    const ctx = this.ctx;
    this.store.set({
      trayLeft: ctx.kind === "challenge" ? trayLeft(ctx.def, playerParts(ctx.def, this.machine)) : null,
      coins: this.ws.coins,
      costs,
      tiers: this.tiers,
      tierPrices,
      expandPrice: bench ? expansionCost(this.workshop, this.ws.expansions) : null,
      grid: this.machine.grid,
      delivered: this.ws.delivered,
      completed: this.ws.completed,
      earned: this.ws.earned,
      bestCombo: this.ws.bestCombo,
      runTicks: this.ws.runTicks,
    });
  }

  /** Buys the next tier of a part (every copy upgrades). */
  upgrade(part: PartId): void {
    if (this.state.mode !== "build" || this.ctx.kind !== "bench") return;
    const r = buyTier(this.ws, this.tiers, part);
    if (typeof r === "string") {
      this.store.set({ problem: r, notice: null });
      return;
    }
    this.ws = r.state;
    this.tiers = r.tiers;
    this.view?.setTiers(this.tiers);
    this.view?.setMachine(this.machine);
    this.store.set({ problem: null, notice: `${partDef(part).name} upgraded to tier ${this.tiers[part] ?? 1}` });
    this.syncEconomy();
    this.refreshGhost();
  }

  /** Buys two more columns of Bench. */
  expandGrid(): void {
    if (this.state.mode !== "build" || this.ctx.kind !== "bench") return;
    const r = buyExpansion(this.workshop, this.ws);
    if (typeof r === "string") {
      this.store.set({ problem: r, notice: null });
      return;
    }
    this.ws = r;
    this.editor.resizeGrid(r.machine.grid);
    this.store.set({ problem: null, notice: `The Bench is now ${r.machine.grid.w} cells wide` });
  }

  /** Sends coins to the Grand Contraption. Meeting the goal opens the completion screen. */
  deliver(): void {
    if (this.ctx.kind !== "bench") return;
    const before = this.ws;
    if (spendable(before) < 1) {
      this.store.set({ problem: "No coins to deliver yet", notice: null });
      return;
    }
    this.ws = deliver(this.workshop, before);
    const sent = before.coins - this.ws.coins;
    this.store.set({ problem: null, notice: sent > 0 ? `Delivered ${sent} coins to the Grand Contraption` : null });
    if (this.ws.completed && !before.completed) this.store.set({ celebrating: true });
    this.syncEconomy();
  }

  closeCompletion(): void {
    this.store.set({ celebrating: false });
  }

  toggleSound(): void {
    this.setSettings({ sound: !this.state.sound });
  }

  /** Changes settings (sound, volume, starting speed, keyboard help). */
  setSettings(patch: Partial<Settings>): void {
    const settings = { ...this.state.settings, ...patch };
    this.save.settings = settings;
    this.audio?.setEnabled(settings.sound);
    this.audio?.setVolume?.(settings.volume);
    this.store.set({ settings, sound: settings.sound });
  }

  // ----------------------------------------------------------- navigation

  /** Shows the title screen (the machine on screen stays as it is behind it). */
  showTitle(): void {
    if (this.state.mode === "run") this.stopRun();
    this.keepDraft();
    this.store.set({ screen: "title", result: null, tool: null });
    this.refreshGhost();
  }

  /** Goes to the Bench (from the title, the challenge list or a challenge). */
  openBench(): void {
    if (this.ctx.kind !== "bench") this.enterBench();
    this.store.set({ screen: "bench" });
  }

  /** Shows the workshop's challenge list. */
  showChallenges(): void {
    if (this.state.mode === "run") this.stopRun();
    this.keepDraft();
    this.store.set({ screen: "challenges", result: null, tool: null, records: { ...this.save.challenges } });
    this.refreshGhost();
  }

  /** The workshop's challenges, in play order. */
  get challenges(): ChallengeDef[] {
    return workshopChallenges(this.workshop.workshop);
  }

  /** Opens a challenge in build mode, restoring the player's last attempt. */
  startChallenge(id: string): void {
    const def = challengeDef(id);
    const rec = this.save.challenges[id];
    const saved = rec?.draft ?? rec?.solution ?? [];
    const machine = challengeMachine(def, saved);
    this.enterChallenge(def, challengeEditProblem(def, machine) === null ? machine : challengeMachine(def, []), false);
  }

  /** Opens the next challenge in the list (after a result), or the list after the last. */
  nextChallenge(): void {
    const ctx = this.ctx;
    const list = this.challenges;
    const i = ctx.kind === "challenge" ? list.findIndex((c) => c.id === ctx.def.id) : -1;
    const next = list[i + 1];
    if (ctx.kind === "challenge" && ctx.playtest) return;
    if (next) {
      this.keepDraft();
      this.startChallenge(next.id);
    } else this.showChallenges();
  }

  /** Clears the challenge's placed parts (one undoable edit). */
  clearChallenge(): void {
    const ctx = this.ctx;
    if (ctx.kind !== "challenge" || this.state.mode !== "build") return;
    this.ed.load(challengeMachine(ctx.def, []));
    this.select(-1);
  }

  private enterChallenge(def: ChallengeDef, machine: Machine, playtest: boolean): void {
    if (this.state.mode === "run") this.stopRun();
    this.keepDraft();
    this.ctx = { kind: "challenge", def, playtest, tracker: null };
    const list = this.challenges;
    const n = list.findIndex((c) => c.id === def.id);
    const progress = { value: 0, target: def.target.type === "coinsInWindow" ? def.target.coins : def.target.type === "comboAtLeast" ? def.target.combo : def.fixed.filter((p) => p.part === "bin").length };
    this.store.set({
      screen: "challenge",
      challenge: {
        id: def.id,
        title: def.title,
        note: def.note ?? null,
        goal: describeTarget(def.target),
        windowTicks: def.target.windowTicks,
        number: n + 1,
        count: list.length,
        ...progress,
        met: false,
        playtest,
      },
      result: null,
      tray: Object.keys(def.tray),
      fixedCount: def.fixed.length,
    });
    this.swapMachine(machine, (_prev, next) => challengeEditProblem(def, next), {});
  }

  private enterBench(): void {
    if (this.state.mode === "run") this.stopRun();
    this.keepDraft();
    this.ctx = { kind: "bench" };
    this.store.set({ challenge: null, result: null, tray: [...this.workshop.tray], fixedCount: 0, screen: "bench" });
    this.swapMachine(this.ws.machine, (_prev, next) => editProblem(this.ws, next), this.tiers);
  }

  /**
   * The level editor's sandbox: every Garage part, free and unlimited, on a
   * grid of any size. `machine` replaces the sandbox's machine (null keeps it).
   */
  enterDesign(machine: Machine | null): void {
    if (this.state.mode === "run") this.stopRun();
    this.ctx = { kind: "design" };
    const m = machine ?? this.designMachine ?? { version: 1 as const, grid: { w: 12, h: 10 }, parts: [] };
    this.designMachine = null;
    this.store.set({ screen: "design", challenge: null, result: null, tray: [...this.workshop.tray], fixedCount: 0 });
    this.swapMachine(m, () => null, {});
  }

  /** Design only: resizes the sandbox grid (refused if a part would fall outside). */
  setDesignGrid(w: number, h: number): string | null {
    if (this.ctx.kind !== "design" || this.state.mode !== "build") return "Only in the level editor's build mode";
    const outside = this.machine.parts.some((p) => {
      const r = partBounds(p);
      return r.x + r.w > w || r.y + r.h > h;
    });
    if (w < 4 || h < 4 || w > 40 || h > 30) return "Grids are 4x4 to 40x30";
    if (outside) return "A part would fall outside the grid";
    this.ed.resizeGrid({ w, h });
    return null;
  }

  /** Design only: plays the given challenge (built from the sandbox) without recording results. */
  playtest(def: ChallengeDef): void {
    if (this.ctx.kind !== "design") return;
    this.designMachine = structuredClone(this.machine);
    this.enterChallenge(def, challengeMachine(def, []), true);
  }

  /** Leaves a playtest for the level editor's sandbox, as it was. */
  backToDesign(): void {
    if (this.ctx.kind === "challenge" && this.ctx.playtest) this.enterDesign(null);
  }

  /** Swaps the machine on screen and the rules for editing it. */
  private swapMachine(machine: Machine, guard: EditGuard, tiers: Tiers): void {
    this.ed = this.newEditor(machine, guard);
    this.drag = null;
    this.store.set({ tool: null, selected: -1, problem: null, notice: null });
    this.view?.setTiers(tiers);
    this.view?.setFixed?.(this.state.fixedCount);
    this.view?.setHidden(-1);
    this.view?.setHighlight(-1);
    this.onMachineChanged();
  }

  /** Starts over with a fresh save, keeping settings. Returns the new save. */
  resetProgress(): SaveData {
    if (this.state.mode === "run") this.stopRun();
    const fresh = newSave();
    fresh.settings = { ...this.state.settings };
    this.save = fresh;
    const ws = fresh.workshops[this.workshop.id];
    if (!ws) throw new Error(`Save has no progress for ${this.workshop.id}`);
    this.ws = ws;
    this.tiers = {};
    this.enterBench();
    this.store.set({ blueprints: 0, records: {}, screen: "title" });
    return this.toSave();
  }

  // ------------------------------------------------------- machine codes

  /** The machine as a shareable code (with the tiers it runs at). */
  exportCode(): string {
    const used: Tiers = {};
    for (const p of this.machine.parts) {
      const t = this.tiers[p.part];
      if (t) used[p.part] = t;
    }
    return encodeMachine(this.machine, used);
  }

  /**
   * Replaces the machine with one from a code, paying for its parts (and
   * refunding the old ones) like any edit. Undo brings the old machine back.
   * Returns a reason on failure.
   */
  importCode(code: string): string | null {
    if (this.state.mode !== "build") return "Return to build mode first";
    if (this.ctx.kind === "challenge") return "Machine codes are for the Bench";
    let decoded;
    try {
      decoded = decodeMachine(code);
    } catch (e) {
      const problem = e instanceof Error ? e.message : String(e);
      this.store.set({ problem, notice: null });
      return problem;
    }
    const { w, h } = this.machine.grid;
    const outside = decoded.machine.parts.some((p) => {
      const r = partBounds(p);
      return r.x + r.w > w || r.y + r.h > h;
    });
    const problem = outside ? `This machine needs a Bench ${decoded.machine.grid.w} cells wide; expand yours first` : this.editor.load(decoded.machine);
    this.store.set({ problem, notice: problem ? null : `Imported a machine with ${decoded.machine.parts.length} parts`, selected: -1 });
    return problem;
  }

  // ------------------------------------------------------------ build mode

  selectTool(part: PartId | null): void {
    if (this.state.mode !== "build") return;
    if (part !== null && !this.tray.includes(part)) return;
    const keep = this.state.tool;
    const tool = part === null ? null : keep?.part === part ? keep : defaultTool(part);
    this.store.set({ tool, selected: -1, problem: null });
    this.view?.setHighlight(-1);
    this.refreshGhost();
  }

  /** Set a config value on the active tool (e.g. ramp length from the tray). */
  setToolConfig(key: string, value: number): void {
    const tool = this.state.tool;
    if (!tool || !hasConfig(tool.part, key)) return;
    this.store.set({ tool: { ...tool, config: { ...tool.config, [key]: value } } });
    this.refreshGhost();
  }

  hoverAt(cell: { x: number; y: number } | null): void {
    this.hover = cell;
    if (cell && this.drag) {
      const x = Math.floor(cell.x) - this.drag.grabX;
      const y = Math.floor(cell.y) - this.drag.grabY;
      if (x !== this.drag.x || y !== this.drag.y) {
        this.drag.x = x;
        this.drag.y = y;
        this.drag.moved = true;
        this.view?.setHidden(this.drag.index);
      }
    }
    this.refreshGhost();
  }

  press(cell: { x: number; y: number }, button: 0 | 2): void {
    this.hover = cell;
    if (this.state.mode !== "build") return;
    const x = Math.floor(cell.x);
    const y = Math.floor(cell.y);
    const hit = partAt(this.machine, cell.x, cell.y);
    const fixed = hit >= 0 && hit < this.state.fixedCount;
    if (button === 2) {
      if (hit >= 0) this.remove(hit);
      else this.selectTool(null);
      return;
    }
    const tool = this.state.tool;
    if (tool) {
      const problem = this.editor.place(toolPart(tool, x, y));
      if (problem) this.store.set({ problem });
      else if (tool.part === "source") this.store.set({ tool: null }); // only one per machine
      this.refreshGhost();
      return;
    }
    this.select(hit);
    if (fixed) {
      this.store.set({ notice: `This ${partDef(this.machine.parts[hit]?.part ?? "ramp").name} is fixed in this challenge` });
      return;
    }
    if (hit >= 0) {
      const p = this.machine.parts[hit];
      if (p) this.drag = { index: hit, grabX: x - p.x, grabY: y - p.y, x: p.x, y: p.y, moved: false };
    }
  }

  release(cell?: { x: number; y: number }): void {
    if (cell) this.hoverAt(cell);
    const drag = this.drag;
    this.drag = null;
    if (!drag) return;
    this.view?.setHidden(-1);
    if (drag.moved) {
      const problem = this.editor.move(drag.index, drag.x, drag.y);
      this.store.set({ problem });
    }
    this.refreshGhost();
  }

  select(index: number): void {
    this.store.set({ selected: index, problem: null });
    this.view?.setHighlight(index);
  }

  /** R: rotate the tool, or the selected part, a quarter turn clockwise. */
  rotate(): void {
    this.reshape((p) => (canRotate(p.part) ? { ...p, rot: ((p.rot + 1) % 4) as Rot } : p), (p) => (canRotate(p.part) ? null : `${partDef(p.part).name} only works upright`));
  }

  /** F: mirror a ramp, domino row, splitter or seesaw. */
  flip(): void {
    this.reshape((p) => (canFlip(p.part) ? { ...p, config: { ...p.config, flip: p.config?.["flip"] === 1 ? 0 : 1 } } : p));
  }

  /** P: next splitter pattern (L/R, L/L/R). */
  cyclePattern(): void {
    this.reshape((p) => {
      if (p.part !== "splitter") return p;
      const cur = Number(p.config?.["pattern"] ?? 0);
      return { ...p, config: { ...p.config, pattern: (cur + 1) % SPLITTER_PATTERNS.length } };
    });
  }

  /** [ and ]: shorten or lengthen a ramp. */
  resize(delta: number): void {
    this.reshape((p) => {
      if (p.part !== "ramp") return p;
      const def = partDef("ramp");
      const cur = Number(p.config?.["length"] ?? def.footprint.w);
      const length = Math.min(def.stats["maxLength"] ?? 4, Math.max(def.stats["minLength"] ?? 1, cur + delta));
      return { ...p, config: { ...p.config, length } };
    });
  }

  private reshape(change: (p: PlacedPart) => PlacedPart, why: (p: PlacedPart) => string | null = () => null): void {
    if (this.state.mode !== "build") return;
    const tool = this.state.tool;
    if (tool) {
      const before = toolPart(tool, 0, 0);
      const next = change(before);
      const config: Record<string, number> = {};
      for (const [k, v] of Object.entries(next.config ?? {})) if (typeof v === "number") config[k] = v;
      this.store.set({ tool: { part: tool.part, rot: next.rot, config }, problem: why(before) });
      this.refreshGhost();
      return;
    }
    const i = this.state.selected;
    const p = this.machine.parts[i];
    if (!p) return;
    if (i < this.state.fixedCount) {
      this.store.set({ problem: "That part is fixed in this challenge", notice: null });
      return;
    }
    const problem = why(p) ?? this.editor.replace(i, change(p));
    this.store.set({ problem });
  }

  deleteSelected(): void {
    if (this.state.selected >= 0) this.remove(this.state.selected);
  }

  private remove(index: number): void {
    if (this.state.mode !== "build") return;
    if (index < this.state.fixedCount) {
      this.store.set({ problem: "That part is fixed in this challenge", notice: null });
      return;
    }
    this.editor.remove(index);
    this.select(-1);
  }

  undo(): void {
    if (this.state.mode !== "build") return;
    if (this.editor.undo()) this.select(-1);
    else if (this.editor.refused) this.store.set({ problem: `Can't undo: ${this.editor.refused}` });
  }

  redo(): void {
    if (this.state.mode !== "build") return;
    if (this.editor.redo()) this.select(-1);
    else if (this.editor.refused) this.store.set({ problem: `Can't redo: ${this.editor.refused}` });
  }

  private onMachineChanged(): void {
    const m = this.editor.machine;
    this.store.set({
      canUndo: this.editor.canUndo,
      canRedo: this.editor.canRedo,
      hasSource: m.parts.some((p) => p.part === "source"),
      partCount: m.parts.length,
    });
    this.syncEconomy();
    if (this.state.selected >= m.parts.length) this.select(-1);
    this.view?.setMachine(m);
    this.view?.setHighlight(this.state.selected);
    this.refreshGhost();
  }

  private refreshGhost(): void {
    const view = this.view;
    const st = this.state;
    if (st.mode !== "build") {
      view?.setGhost(null);
      return;
    }
    if (this.drag?.moved) {
      const p = this.machine.parts[this.drag.index];
      if (!p) return;
      const moved = { ...p, x: this.drag.x, y: this.drag.y };
      const problem = this.editor.problem(moved, this.drag.index);
      this.store.set({ problem });
      view?.setGhost({ part: moved, valid: problem === null });
      return;
    }
    if (st.tool && this.hover) {
      const p = toolPart(st.tool, Math.floor(this.hover.x), Math.floor(this.hover.y));
      const problem = this.editor.placeProblem(p);
      this.store.set({ problem });
      view?.setGhost({ part: p, valid: problem === null });
      return;
    }
    view?.setGhost(null);
  }

  // -------------------------------------------------------------- run mode

  /** Build -> run (loads a fresh Sim) or run -> build. */
  async toggleRun(): Promise<void> {
    if (this.state.mode === "run") {
      this.stopRun();
      return;
    }
    if (this.state.loading) return;
    if (this.state.screen === "title" || this.state.screen === "challenges") return;
    const id = ++this.runId;
    this.drag = null;
    this.view?.setHidden(-1);
    const ctx = this.ctx;
    if (ctx.kind === "challenge") {
      ctx.tracker = new ChallengeTracker(ctx.def, this.machine);
      this.syncChallenge();
    }
    this.tally.clear();
    this.store.set({
      mode: "run",
      loading: true,
      paused: false,
      speed: this.state.settings.defaultSpeed,
      selected: -1,
      problem: null,
      notice: null,
      result: null,
      runCoins: 0,
      runCombo: 0,
      runTally: [],
      tick: 0,
      marbles: 0,
    });
    this.view?.setHighlight(-1);
    this.view?.setGuides(false);
    this.refreshGhost();
    const sim = createSim(this.makeBackend);
    try {
      // Challenges are scored at tier 1, so every player's numbers compare.
      await sim.load(this.machine, this.seed, { tiers: this.ctx.kind === "bench" ? this.tiers : {} });
    } catch (e) {
      sim.dispose();
      if (id === this.runId) {
        this.store.set({ mode: "build", loading: false, problem: e instanceof Error ? e.message : String(e) });
        this.view?.setGuides(true);
      }
      return;
    }
    if (id !== this.runId) {
      sim.dispose(); // stopped while loading
      return;
    }
    this.sim = sim;
    this.stepper.reset();
    this.curr = sim.snapshot();
    this.prev = null;
    this.view?.setSnapshots(null, this.curr);
    this.store.set({ loading: false });
  }

  private tallyView(): PartTally[] {
    return [...this.tally.values()].map((t) => ({ ...t })).sort((a, b) => b.base + b.bonus - (a.base + a.bonus));
  }

  private stopRun(): void {
    this.runId++;
    this.sim?.dispose();
    this.sim = null;
    this.prev = this.curr = null;
    this.view?.setSnapshots(null, null);
    this.view?.clearPopups();
    this.view?.setGuides(true);
    this.store.set({ mode: "build", loading: false, paused: false, tick: 0, marbles: 0, result: null });
    if (this.ctx.kind === "challenge") {
      this.ctx.tracker = null;
      this.syncChallenge();
    }
    this.refreshGhost();
  }

  /** Mirrors the challenge run's progress into the HUD. */
  private syncChallenge(): void {
    const ctx = this.ctx;
    const view = this.state.challenge;
    if (ctx.kind !== "challenge" || !view) return;
    const t = ctx.tracker;
    const p = t ? t.progress() : { value: 0, goal: view.target };
    this.store.set({ challenge: { ...view, value: p.value, target: p.goal, met: t?.met ?? false } });
  }

  /** Challenge only: plays the rest of the window instantly and shows the result. */
  skipToResult(): void {
    const ctx = this.ctx;
    const sim = this.sim;
    if (ctx.kind !== "challenge" || !ctx.tracker || !sim || this.state.result) return;
    this.view?.clearPopups();
    let tick = this.curr?.tick ?? 0;
    while (tick < ctx.tracker.windowTicks) {
      sim.step();
      tick++;
      const events = sim.drainEvents();
      ctx.tracker.observe(events);
      tallyPayouts(this.tally, this.machine, events);
    }
    this.prev = null;
    this.curr = sim.snapshot();
    this.view?.setSnapshots(null, this.curr);
    this.store.set({ tick: this.curr.tick, marbles: this.curr.marbles.length, runCoins: ctx.tracker.coins, runCombo: ctx.tracker.maxCombo, runTally: this.tallyView() });
    this.finishChallenge();
  }

  /** The window has closed: score the run, record it and show the result. */
  private finishChallenge(): void {
    const ctx = this.ctx;
    if (ctx.kind !== "challenge" || !ctx.tracker) return;
    this.syncChallenge();
    const player = playerParts(ctx.def, this.machine);
    const result = ctx.tracker.result(player);
    let rec: RecordedRun;
    if (ctx.playtest) {
      rec = recordRun(ctx.def, undefined, result, player);
      rec.blueprints = 0;
    } else {
      rec = recordRun(ctx.def, this.save.challenges[ctx.def.id], result, player);
      this.save.challenges[ctx.def.id] = rec.best;
      this.save.currencies.blueprints += rec.blueprints;
    }
    this.store.set({
      paused: true,
      result: { ...result, challenge: ctx.def.id, blueprints: rec.blueprints, improved: rec.improved, best: rec.best, solution: structuredClone(player) },
      blueprints: this.save.currencies.blueprints,
      records: { ...this.save.challenges },
    });
  }

  /** Closes the result and returns to build mode to try again. */
  closeResult(): void {
    if (this.state.mode === "run") this.stopRun();
    this.store.set({ result: null });
  }

  togglePause(): void {
    if (this.state.mode === "run" && !this.state.result) this.store.set({ paused: !this.state.paused });
  }

  setSpeed(speed: Speed): void {
    this.store.set({ speed });
  }

  /** Advance exactly one tick (pauses first). */
  stepOnce(): void {
    if (this.state.mode !== "run" || !this.sim || this.state.result) return;
    this.store.set({ paused: true });
    this.runTicks(1);
  }

  /** Called every animation frame with real elapsed seconds. */
  frame(dt: number): void {
    const st = this.state;
    let alpha = 1;
    let animDt = 0;
    if (st.mode === "run" && this.sim && !st.loading) {
      const speed = st.paused ? 0 : st.speed;
      const steps = this.stepper.advance(dt, speed);
      if (steps > 0) this.runTicks(steps);
      alpha = st.paused ? 1 : this.stepper.alpha;
      animDt = dt * speed;
    }
    this.view?.render(alpha, animDt, dt);
  }

  private runTicks(n: number): void {
    const sim = this.sim;
    if (!sim) return;
    const ctx = this.ctx;
    const tracker = ctx.kind === "challenge" ? ctx.tracker : null;
    if (tracker) {
      // A challenge run stops exactly when its window closes.
      if (this.state.result) return;
      n = Math.min(n, tracker.windowTicks - (this.curr?.tick ?? 0));
      if (n <= 0) return;
    }
    for (let i = 0; i < n; i++) {
      // Only the last two ticks are needed for interpolation.
      if (i === n - 1) this.prev = n === 1 ? this.curr : sim.snapshot();
      sim.step();
    }
    this.curr = sim.snapshot();
    let earned = 0;
    let combo = 0;
    const events = sim.drainEvents();
    for (const e of events) {
      if (e.type !== "payout") continue;
      earned += e.amount;
      combo = Math.max(combo, e.combo);
      this.view?.payout(e.part, e.amount, e.combo, e.multiplier);
      this.audio?.payout(e.combo);
    }
    const paid = earned > 0;
    if (paid) tallyPayouts(this.tally, this.machine, events);
    // Only the Bench banks coins; challenge and sandbox payouts are for show and score.
    if (ctx.kind === "bench") this.ws = earn(this.ws, earned, combo, n);
    if (tracker) {
      tracker.observe(events);
      this.syncChallenge();
    }
    this.view?.setSnapshots(this.prev, this.curr);
    this.store.set({
      runCoins: this.curr.coins,
      runCombo: Math.max(this.state.runCombo, combo),
      ...(paid ? { runTally: this.tallyView() } : {}),
      tick: this.curr.tick,
      marbles: this.curr.marbles.length,
      coins: this.ws.coins,
      earned: this.ws.earned,
      bestCombo: this.ws.bestCombo,
      runTicks: this.ws.runTicks,
    });
    if (tracker && this.curr.tick >= tracker.windowTicks) this.finishChallenge();
  }

  // ------------------------------------------------------------- keyboard

  /** Handles a key press; returns true if it was used (caller prevents default). */
  key(key: string, mods: Mods = {}): boolean {
    const k = key.length === 1 ? key.toLowerCase() : key;
    const st = this.state;
    if (st.celebrating) {
      if (k === "Escape" || k === "Enter" || k === " ") this.closeCompletion();
      return true;
    }
    if (st.screen === "title") return false;
    if (st.screen === "challenges") {
      if (k !== "Escape") return false;
      this.openBench();
      return true;
    }
    if (st.result) {
      if (k === "Escape" || k === "Enter" || k === " " || k === "b") this.closeResult();
      else if (k === "n" && !st.challenge?.playtest) this.nextChallenge();
      else return false;
      return true;
    }
    if (mods.ctrl) {
      if (k === "z" && !mods.shift) this.undo();
      else if (k === "y" || (k === "z" && mods.shift)) this.redo();
      else return false;
      return true;
    }
    if (k === " ") {
      if (st.mode === "build") void this.toggleRun();
      else this.togglePause();
      return true;
    }
    if (st.mode === "run") {
      if (k === "Escape" || k === "b") void this.toggleRun();
      else if (k === ".") this.stepOnce();
      else if (k === "1" || k === "2" || k === "3") this.setSpeed(SPEEDS[Number(k) - 1] ?? 1);
      else return false;
      return true;
    }
    switch (k) {
      case "r":
        this.rotate();
        return true;
      case "f":
        this.flip();
        return true;
      case "p":
        this.cyclePattern();
        return true;
      case "[":
        this.resize(-1);
        return true;
      case "]":
        this.resize(1);
        return true;
      case "Delete":
      case "Backspace":
        this.deleteSelected();
        return true;
      case "Escape":
        this.selectTool(null);
        this.select(-1);
        return true;
      default: {
        const n = Number(k);
        const part = Number.isInteger(n) && n >= 1 ? this.tray[n - 1] : undefined;
        if (part) {
          this.selectTool(part);
          return true;
        }
        return false;
      }
    }
  }
}

