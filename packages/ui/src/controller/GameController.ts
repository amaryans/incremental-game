// Turns player input into core commands. Build mode edits the machine through
// MachineEditor (with undo/redo); run mode drives a Sim at a fixed 60 Hz with
// FixedStepper and hands snapshots to the view. Input arrives already in grid
// cells, so this class has no DOM or Pixi dependency and is tested headless.
import { FixedStepper, MachineEditor, partAt, partDef } from "@rube/core";
import type { BackendFactory, Machine, PartId, PlacedPart, Rot, Sim, Snapshot } from "@rube/core";
import { createSim } from "@rube/core";
import { createStore } from "../store.js";
import type { Store } from "../store.js";

/** What the controller needs from a renderer. MachineRenderer implements it. */
export interface GameView {
  setMachine(machine: Machine): void;
  setGhost(ghost: { part: PlacedPart; valid: boolean } | null): void;
  setHighlight(index: number): void;
  setHidden(index: number): void;
  setGuides(on: boolean): void;
  setSnapshots(prev: Snapshot | null, curr: Snapshot | null): void;
  payout(partIndex: number, amount: number): void;
  clearPopups(): void;
  render(alpha: number, animDt: number, dt: number): void;
}

export interface Tool {
  part: PartId;
  rot: Rot;
  config: Record<string, number>;
}

export type Speed = 1 | 2 | 4;
export const SPEEDS: readonly Speed[] = [1, 2, 4];

export interface GameState {
  mode: "build" | "run";
  loading: boolean;
  paused: boolean;
  speed: Speed;
  tool: Tool | null;
  selected: number;
  /** Why the ghost is red, or why the last edit was refused. */
  problem: string | null;
  canUndo: boolean;
  canRedo: boolean;
  hasSource: boolean;
  partCount: number;
  /** Coins banked from finished runs. */
  bank: number;
  /** Coins earned by the run in progress. */
  runCoins: number;
  tick: number;
  marbles: number;
}

export interface GameOptions {
  machine: Machine;
  tray: PartId[];
  makeBackend: BackendFactory;
  seed?: number;
}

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
  const def = partDef(part);
  const config: Record<string, number> = part === "ramp" ? { length: def.footprint.w, flip: 0 } : {};
  return { part, rot: 0, config };
}

function toolPart(tool: Tool, x: number, y: number): PlacedPart {
  const p: PlacedPart = { part: tool.part, x, y, rot: tool.rot };
  if (Object.keys(tool.config).length) p.config = { ...tool.config };
  return p;
}

function hasConfig(part: PartId, key: string): boolean {
  return part === "ramp" && (key === "length" || key === "flip");
}

export class GameController {
  readonly store: Store<GameState>;
  readonly editor: MachineEditor;
  readonly tray: readonly PartId[];
  private view: GameView | null = null;
  private readonly makeBackend: BackendFactory;
  private readonly seed: number;
  private readonly stepper = new FixedStepper();
  private sim: Sim | null = null;
  private runId = 0;
  private prev: Snapshot | null = null;
  private curr: Snapshot | null = null;
  private hover: { x: number; y: number } | null = null;
  private drag: Drag | null = null;

  constructor(options: GameOptions) {
    this.editor = new MachineEditor(options.machine);
    this.tray = options.tray;
    this.makeBackend = options.makeBackend;
    this.seed = options.seed ?? 1;
    this.store = createStore<GameState>({
      mode: "build",
      loading: false,
      paused: false,
      speed: 1,
      tool: null,
      selected: -1,
      problem: null,
      canUndo: false,
      canRedo: false,
      hasSource: false,
      partCount: 0,
      bank: 0,
      runCoins: 0,
      tick: 0,
      marbles: 0,
    });
    this.editor.subscribe(() => this.onMachineChanged());
    this.onMachineChanged();
  }

  get state(): GameState {
    return this.store.get();
  }

  get machine(): Machine {
    return this.editor.machine;
  }

  attach(view: GameView): void {
    this.view = view;
    view.setMachine(this.machine);
    view.setGuides(true);
    this.refreshGhost();
  }

  // ------------------------------------------------------------ build mode

  selectTool(part: PartId | null): void {
    if (this.state.mode !== "build") return;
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
    this.reshape((p) => ({ ...p, rot: ((p.rot + 1) % 4) as Rot }));
  }

  /** F: mirror a ramp. */
  flip(): void {
    this.reshape((p) => (p.part === "ramp" ? { ...p, config: { ...p.config, flip: p.config?.["flip"] === 1 ? 0 : 1 } } : p));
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

  private reshape(change: (p: PlacedPart) => PlacedPart): void {
    if (this.state.mode !== "build") return;
    const tool = this.state.tool;
    if (tool) {
      const next = change(toolPart(tool, 0, 0));
      const config: Record<string, number> = {};
      for (const [k, v] of Object.entries(next.config ?? {})) if (typeof v === "number") config[k] = v;
      this.store.set({ tool: { part: tool.part, rot: next.rot, config } });
      this.refreshGhost();
      return;
    }
    const i = this.state.selected;
    const p = this.machine.parts[i];
    if (!p) return;
    const problem = this.editor.replace(i, change(p));
    this.store.set({ problem });
  }

  deleteSelected(): void {
    if (this.state.selected >= 0) this.remove(this.state.selected);
  }

  private remove(index: number): void {
    if (this.state.mode !== "build") return;
    this.editor.remove(index);
    this.select(-1);
  }

  undo(): void {
    if (this.state.mode === "build" && this.editor.undo()) this.select(-1);
  }

  redo(): void {
    if (this.state.mode === "build" && this.editor.redo()) this.select(-1);
  }

  private onMachineChanged(): void {
    const m = this.editor.machine;
    this.store.set({
      canUndo: this.editor.canUndo,
      canRedo: this.editor.canRedo,
      hasSource: m.parts.some((p) => p.part === "source"),
      partCount: m.parts.length,
    });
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
      const problem = this.editor.problem(p);
      this.store.set({ problem });
      view?.setGhost({ part: p, valid: problem === null });
      return;
    }
    view?.setGhost(null);
  }

  // -------------------------------------------------------------- run mode

  /** Build -> run (loads a fresh Sim) or run -> build (banks the run's coins). */
  async toggleRun(): Promise<void> {
    if (this.state.mode === "run") {
      this.stopRun();
      return;
    }
    if (this.state.loading) return;
    const id = ++this.runId;
    this.drag = null;
    this.view?.setHidden(-1);
    this.store.set({ mode: "run", loading: true, paused: false, tool: this.state.tool, selected: -1, problem: null, runCoins: 0, tick: 0, marbles: 0 });
    this.view?.setHighlight(-1);
    this.view?.setGuides(false);
    this.refreshGhost();
    const sim = createSim(this.makeBackend);
    try {
      await sim.load(this.machine, this.seed);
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

  private stopRun(): void {
    this.runId++;
    this.sim?.dispose();
    this.sim = null;
    this.prev = this.curr = null;
    this.view?.setSnapshots(null, null);
    this.view?.clearPopups();
    this.view?.setGuides(true);
    this.store.set({ mode: "build", loading: false, paused: false, bank: this.state.bank + this.state.runCoins, runCoins: 0, tick: 0, marbles: 0 });
    this.refreshGhost();
  }

  togglePause(): void {
    if (this.state.mode === "run") this.store.set({ paused: !this.state.paused });
  }

  setSpeed(speed: Speed): void {
    this.store.set({ speed });
  }

  /** Advance exactly one tick (pauses first). */
  stepOnce(): void {
    if (this.state.mode !== "run" || !this.sim) return;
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
    for (let i = 0; i < n; i++) {
      // Only the last two ticks are needed for interpolation.
      if (i === n - 1) this.prev = n === 1 ? this.curr : sim.snapshot();
      sim.step();
    }
    this.curr = sim.snapshot();
    for (const e of sim.drainEvents()) {
      if (e.type === "payout") this.view?.payout(e.part, e.amount);
    }
    this.view?.setSnapshots(this.prev, this.curr);
    this.store.set({ runCoins: this.curr.coins, tick: this.curr.tick, marbles: this.curr.marbles.length });
  }

  // ------------------------------------------------------------- keyboard

  /** Handles a key press; returns true if it was used (caller prevents default). */
  key(key: string, mods: Mods = {}): boolean {
    const k = key.length === 1 ? key.toLowerCase() : key;
    const st = this.state;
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
