// Grid geometry helpers. Everything is exact: quarter turns only, no trig.
import type { Rot } from "../types.js";
import type { Vec2 } from "../sim/physics/PhysicsBackend.js";

export interface Size {
  w: number;
  h: number;
}

/** Footprint size after rotation: odd quarter turns swap width and height. */
export function rotatedSize(size: Size, rot: Rot): Size {
  return rot % 2 === 0 ? { w: size.w, h: size.h } : { w: size.h, h: size.w };
}

/**
 * Maps a point in the unrotated footprint (size w x h, origin top-left, +y
 * down) into the rotated footprint. Each quarter turns clockwise on screen.
 */
export function rotateInFootprint(p: Vec2, size: Size, rot: Rot): Vec2 {
  switch (rot) {
    case 0:
      return { x: p.x, y: p.y };
    case 1:
      return { x: size.h - p.y, y: p.x };
    case 2:
      return { x: size.w - p.x, y: size.h - p.y };
    case 3:
      return { x: p.y, y: size.w - p.x };
  }
}

/** Axis-aligned rectangle [x0, x1] x [y0, y1] as four corner points. */
export function rect(x0: number, y0: number, x1: number, y1: number): Vec2[] {
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}
