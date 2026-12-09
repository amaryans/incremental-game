// Render-side interpolation between the last two Sim snapshots. Rendering runs
// at the display rate while the Sim ticks at a fixed 60 Hz.
import type { MarbleState } from "@rube/core";

export interface DrawnMarble {
  id: number;
  x: number;
  y: number;
  angle: number;
}

/**
 * Positions at `alpha` (0 = previous tick, 1 = current tick). Both lists are in
 * ascending id order. Marbles new this tick draw at their current position;
 * marbles gone this tick (paid out, lost) are not drawn.
 */
export function interpolateMarbles(prev: readonly MarbleState[], curr: readonly MarbleState[], alpha: number, out: DrawnMarble[] = []): DrawnMarble[] {
  out.length = 0;
  let j = 0;
  for (const c of curr) {
    while (j < prev.length && (prev[j]?.id ?? Infinity) < c.id) j++;
    const p = prev[j];
    if (p && p.id === c.id) {
      out.push({ id: c.id, x: p.x + (c.x - p.x) * alpha, y: p.y + (c.y - p.y) * alpha, angle: p.angle + (c.angle - p.angle) * alpha });
    } else {
      out.push({ id: c.id, x: c.x, y: c.y, angle: c.angle });
    }
  }
  return out;
}
