// Aiming: from the camera to a grid cell on the machine, and how far back the
// camera can sit without going through a wall. Pure maths, tested headless.
import { partBounds } from "@rube/core";
import type { PlacedPart } from "@rube/core";
import type { Tool } from "@rube/ui";
import { CELL, FRAME, MARBLE_Z, frameTop } from "./layout.js";
import type { Box, GridSize } from "./layout.js";
import type { Vec3 } from "./player.js";

export interface Cell {
  x: number;
  y: number;
}

/** Room position of a grid point (cells, +y down) at a depth in cells. */
export function gridToRoom(grid: GridSize, x: number, y: number, depth = MARBLE_Z): Vec3 {
  return { x: FRAME.left + x * CELL, y: frameTop(grid) - y * CELL, z: FRAME.z + depth * CELL };
}

/** The grid point a ray meets, or null if it misses the frame. */
export function aimAtGrid(grid: GridSize, from: Vec3, dir: Vec3): Cell | null {
  if (dir.z > -1e-3) return null;
  const t = (FRAME.z + MARBLE_Z * CELL - from.z) / dir.z;
  if (t <= 0) return null;
  const x = (from.x + dir.x * t - FRAME.left) / CELL;
  const y = (frameTop(grid) - (from.y + dir.y * t)) / CELL;
  return x < 0 || y < 0 || x >= grid.w || y >= grid.h ? null : { x, y };
}

/**
 * Shifts the aimed point so the held part is centred on the crosshair (the
 * game places parts by their top-left cell), and keeps it inside the frame.
 */
export function centreTool(tool: Tool, aim: Cell, grid: GridSize): Cell {
  const part: PlacedPart = { part: tool.part, x: 0, y: 0, rot: tool.rot, config: tool.config };
  const { w, h } = partBounds(part);
  const fit = (v: number, size: number, max: number) => Math.min(Math.max(0, max - size), Math.max(0, Math.floor(v - (size - 1) / 2)));
  return { x: fit(aim.x, w, grid.w) + 0.5, y: fit(aim.y, h, grid.h) + 0.5 };
}

/** Distance along a unit ray to the first solid or room wall, up to `max`. */
export function clearDistance(from: Vec3, dir: Vec3, max: number, solids: readonly Box[], room: Box): number {
  let best = max;
  const axes = ["x", "y", "z"] as const;
  for (const a of axes) {
    if (dir[a] > 1e-9) best = Math.min(best, (room[`${a}1`] - from[a]) / dir[a]);
    else if (dir[a] < -1e-9) best = Math.min(best, (room[`${a}0`] - from[a]) / dir[a]);
  }
  for (const b of solids) {
    let near = 0;
    let far = best;
    for (const a of axes) {
      const lo = b[`${a}0`] - from[a];
      const hi = b[`${a}1`] - from[a];
      if (Math.abs(dir[a]) < 1e-9) {
        if (lo > 0 || hi < 0) far = -1;
        continue;
      }
      const t0 = lo / dir[a];
      const t1 = hi / dir[a];
      near = Math.max(near, Math.min(t0, t1));
      far = Math.min(far, Math.max(t0, t1));
    }
    if (near <= far && near > 0) best = Math.min(best, near);
  }
  return Math.max(0, best);
}
