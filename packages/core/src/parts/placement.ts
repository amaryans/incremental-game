// Where a placed part sits on the grid, and whether it may sit there. Shared by
// Sim.load (which throws) and the build-mode editor (which reports).
import { PART_BEHAVIORS } from "./index.js";
import { partDef } from "./catalog.js";
import { rotatedSize } from "./geometry.js";
import type { Machine, PlacedPart } from "../types.js";

export interface CellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The cells a part covers: its rotated footprint at its top-left cell. */
export function partBounds(p: PlacedPart): CellRect {
  const behavior = PART_BEHAVIORS.get(p.part);
  if (!behavior) throw new Error(`Unknown part "${p.part}"`);
  const size = rotatedSize(behavior.size(partDef(p.part), p), p.rot);
  return { x: p.x, y: p.y, w: size.w, h: size.h };
}

/** Throws if a part is unknown, misconfigured or not fully inside the grid. */
export function checkPart(grid: Machine["grid"], p: PlacedPart): CellRect {
  const where = `${p.part} at (${p.x}, ${p.y})`;
  const behavior = PART_BEHAVIORS.get(p.part);
  if (!behavior) throw new Error(`Unknown part "${p.part}"`);
  if (!Number.isInteger(p.x) || !Number.isInteger(p.y)) throw new Error(`${where}: position must be whole cells`);
  if (p.rot !== 0 && p.rot !== 1 && p.rot !== 2 && p.rot !== 3) throw new Error(`${where}: rot must be 0-3`);
  if (behavior.rotatable === false && p.rot !== 0) throw new Error(`${partDef(p.part).name} can't be rotated`);
  behavior.validate(partDef(p.part), p);
  const r = partBounds(p);
  if (r.x < 0 || r.y < 0 || r.x + r.w > grid.w || r.y + r.h > grid.h) throw new Error(`${where}: outside the grid`);
  return r;
}
