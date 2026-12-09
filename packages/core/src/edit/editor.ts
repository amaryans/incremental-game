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

export class MachineEditor {
  private current: Machine;
  private readonly past: Machine[] = [];
  private future: Machine[] = [];
  private readonly listeners = new Set<() => void>();

  constructor(machine: Machine) {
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

  place(p: PlacedPart): string | null {
    const problem = this.problem(p);
    if (problem) return problem;
    this.commit({ ...this.current, parts: [...this.current.parts, structuredClone(p)] });
    return null;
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
    this.commit({ ...this.current, parts });
    return null;
  }

  move(index: number, x: number, y: number): string | null {
    const old = this.current.parts[index];
    if (!old) return "No such part";
    return this.replace(index, { ...old, x, y });
  }

  remove(index: number): boolean {
    if (!this.current.parts[index]) return false;
    this.commit({ ...this.current, parts: this.current.parts.filter((_, i) => i !== index) });
    return true;
  }

  undo(): boolean {
    const prev = this.past.pop();
    if (!prev) return false;
    this.future.push(this.current);
    this.current = prev;
    this.emit();
    return true;
  }

  redo(): boolean {
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(this.current);
    this.current = next;
    this.emit();
    return true;
  }

  private commit(next: Machine): void {
    this.past.push(this.current);
    if (this.past.length > HISTORY_LIMIT) this.past.shift();
    this.future = [];
    this.current = next;
    this.emit();
  }

  private emit(): void {
    for (const l of [...this.listeners]) l();
  }
}
