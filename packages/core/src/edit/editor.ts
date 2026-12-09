// Build-mode editing: the commands the UI sends into core while the machine is
// paused. Every change produces a new Machine (old ones are never mutated) and
// goes on an undo stack. Edits that would make an invalid machine are refused
// with a human-readable reason, so the UI can show it on the red ghost.
import { checkPart, partBounds } from "../parts/placement.js";
import type { Machine, PlacedPart } from "../types.js";

export { partBounds };
export type { CellRect } from "../parts/placement.js";

/** Undo depth. Machines are small, so whole snapshots are cheap. */
const HISTORY_LIMIT = 200;

function overlaps(a: ReturnType<typeof partBounds>, b: ReturnType<typeof partBounds>): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * Why `p` cannot go into `machine` (ignoring the part at index `ignore`, e.g.
 * the one being moved or reshaped), or null if it can.
 */
export function placementProblem(machine: Machine, p: PlacedPart, ignore = -1): string | null {
  let r;
  try {
    r = checkPart(machine.grid, p);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  for (let i = 0; i < machine.parts.length; i++) {
    const other = machine.parts[i];
    if (i === ignore || !other) continue;
    if (p.part === "source" && other.part === "source") return "Only one Marble Source per machine";
    if (overlaps(r, partBounds(other))) return `Overlaps the ${other.part} at (${other.x}, ${other.y})`;
  }
  return null;
}

/** Index of the part covering cell (x, y) (fractions allowed), or -1. */
export function partAt(machine: Machine, x: number, y: number): number {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  return machine.parts.findIndex((p) => {
    const r = partBounds(p);
    return cx >= r.x && cx < r.x + r.w && cy >= r.y && cy < r.y + r.h;
  });
}

/**
 * Decides whether an edit may happen (e.g. whether the player can pay for it).
 * Returns a reason to refuse, or null. Undo and redo are checked too.
 */
export type EditGuard = (prev: Machine, next: Machine) => string | null;

export class MachineEditor {
  private current: Machine;
  private past: Machine[] = [];
  private future: Machine[] = [];
  private readonly listeners = new Set<() => void>();
  /** Why the last undo or redo was refused, or null. */
  refused: string | null = null;

  constructor(
    machine: Machine,
    private readonly guard: EditGuard = () => null,
  ) {
    this.current = structuredClone(machine);
  }

  /** The current machine. Treat as read-only; edits return new machines. */
  get machine(): Machine {
    return this.current;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Why `p` cannot be placed (ignoring part `ignore`), or null. */
  problem(p: PlacedPart, ignore = -1): string | null {
    return placementProblem(this.current, p, ignore);
  }

  /** Why `p` cannot be placed, including whether the guard allows it, or null. */
  placeProblem(p: PlacedPart): string | null {
    return this.problem(p) ?? this.guard(this.current, { ...this.current, parts: [...this.current.parts, p] });
  }

  place(p: PlacedPart): string | null {
    const problem = this.problem(p);
    if (problem) return problem;
    return this.commit({ ...this.current, parts: [...this.current.parts, structuredClone(p)] });
  }

  /** Swaps part `index` for `p` (rotate, flip, resize). */
  replace(index: number, p: PlacedPart): string | null {
    const old = this.current.parts[index];
    if (!old) return "No such part";
    const problem = this.problem(p, index);
    if (problem) return problem;
    if (JSON.stringify(old) === JSON.stringify(p)) return null;
    const parts = [...this.current.parts];
    parts[index] = structuredClone(p);
    return this.commit({ ...this.current, parts });
  }

  move(index: number, x: number, y: number): string | null {
    const old = this.current.parts[index];
    if (!old) return "No such part";
    return this.replace(index, { ...old, x, y });
  }

  remove(index: number): boolean {
    if (!this.current.parts[index]) return false;
    return this.commit({ ...this.current, parts: this.current.parts.filter((_, i) => i !== index) }) === null;
  }

  /** Replaces the whole machine (an imported machine code), as one undoable edit. */
  load(machine: Machine): string | null {
    for (let i = 0; i < machine.parts.length; i++) {
      const p = machine.parts[i];
      if (!p) continue;
      const problem = placementProblem({ ...machine, grid: this.current.grid, parts: machine.parts.slice(0, i) }, p);
      if (problem) return problem;
    }
    return this.commit({ version: 1, grid: this.current.grid, parts: structuredClone(machine.parts) });
  }

  /**
   * Grows the grid (a bought expansion). Not an undoable edit: every machine in
   * the history gets the new grid, so undo never shrinks it back.
   */
  resizeGrid(grid: Machine["grid"]): void {
    const fit = (m: Machine): Machine => ({ ...m, grid: { ...grid } });
    this.past = this.past.map(fit);
    this.future = this.future.map(fit);
    this.current = fit(this.current);
    this.emit();
  }

  undo(): boolean {
    const prev = this.past.at(-1);
    if (!prev) return false;
    this.refused = this.guard(this.current, prev);
    if (this.refused) return false;
    this.past.pop();
    this.future.push(this.current);
    this.current = prev;
    this.emit();
    return true;
  }

  redo(): boolean {
    const next = this.future.at(-1);
    if (!next) return false;
    this.refused = this.guard(this.current, next);
    if (this.refused) return false;
    this.future.pop();
    this.past.push(this.current);
    this.current = next;
    this.emit();
    return true;
  }

  private commit(next: Machine): string | null {
    const refused = this.guard(this.current, next);
    if (refused) return refused;
    this.past.push(this.current);
    if (this.past.length > HISTORY_LIMIT) this.past.shift();
    this.future = [];
    this.current = next;
    this.emit();
    return null;
  }

  private emit(): void {
    for (const l of [...this.listeners]) l();
  }
}
