// Domino Row: one domino per cell standing on a floor. A marble hitting the
// first domino (or a trigger from another part) knocks them over one after
// another; each domino that lands pays out on the combo chain of the marble
// that started it, and the last one triggers the part in the next cell along.
// The row stands back up resetTicks after it falls, once no marble is on it
// (rising dominoes never fling marbles). Unflipped it falls to the right.
//
// Dominoes are kinematic bodies turned about their bottom corner by the
// behavior, so the fall is scripted and identical on every run. Angles are
// fractions of an exact quarter turn; no trig.
import { stat, tierStat } from "./catalog.js";
import { HALF_PI, flipped } from "./behavior.js";
import type { PartBehavior, PartContext } from "./behavior.js";
import { rect } from "./geometry.js";
import type { Vec2 } from "../sim/physics/PhysicsBackend.js";

type Phase = "standing" | "falling" | "down" | "rising";

export const dominoBehavior: PartBehavior = {
  id: "domino",
  rotatable: false,
  flippable: true,
  defaults: () => ({ flip: 0 }),
  size: (def) => def.footprint,
  validate(_def, placed) {
    flipped(placed);
  },
  build(ctx, def, placed, tier) {
    const { w: count, h } = def.footprint;
    const t = stat(def, "thickness");
    const height = stat(def, "height");
    const floorY = h - stat(def, "floorThickness");
    const friction = stat(def, "friction");
    const fall = stat(def, "fallTicks");
    const delay = stat(def, "delayTicks");
    const resetTicks = stat(def, "resetTicks");
    const rise = stat(def, "riseTicks");
    const payout = tierStat(def, tier, "payout");
    const dir = flipped(placed) ? -1 : 1;

    // Shape 0: the floor. Shapes 1..count: dominoes in the order they fall.
    ctx.addStaticBody([{ shape: { kind: "polygon", points: rect(0, floorY, count, h) }, friction, restitution: 0 }]);
    const pivots: Vec2[] = [];
    const bodies: number[] = [];
    for (let i = 0; i < count; i++) {
      const cellX = dir > 0 ? i : count - 1 - i;
      const pivot = { x: cellX + 0.5 + (dir * t) / 2, y: floorY };
      pivots.push(pivot);
      bodies.push(
        ctx.addKinematicBody(pivot, [
          {
            shape: { kind: "box", halfW: t / 2, halfH: height / 2 },
            offset: { x: (-dir * t) / 2, y: -height / 2 },
            friction,
            restitution: 0,
          },
        ]),
      );
    }
    const next = { x: dir > 0 ? placed.x + count : placed.x - 1, y: placed.y };

    let phase: Phase = "standing";
    let start = 0;
    let chain = 0;
    const touching = new Map<number, number>(); // marble -> shapes of this row it touches
    const clear = (c: PartContext) => {
      for (const id of touching.keys()) if (!c.marble(id)) touching.delete(id);
      return touching.size === 0;
    };
    const pose = (c: PartContext, i: number, fraction: number) => {
      const body = bodies[i];
      const pivot = pivots[i];
      if (body !== undefined && pivot) c.setBodyPose(body, pivot, dir * fraction * HALF_PI);
    };
    return {
      onMarbleContact(c, shape, marble) {
        touching.set(marble, (touching.get(marble) ?? 0) + 1);
        if (phase === "standing" && shape === 1) {
          phase = "falling";
          start = c.tick;
          chain = c.chainOf(marble);
        }
      },
      onMarbleContactEnd(_c, _shape, marble) {
        const n = (touching.get(marble) ?? 0) - 1;
        if (n > 0) touching.set(marble, n);
        else touching.delete(marble);
      },
      onTrigger(c, by) {
        if (phase !== "standing") return;
        phase = "falling";
        start = c.tick;
        chain = by;
      },
      beforeStep(c) {
        const k = c.tick - start;
        if (phase === "falling") {
          for (let i = 0; i < count; i++) {
            const local = k - i * delay;
            if (local < 1 || local > fall) continue;
            pose(c, i, local / fall);
            if (local === fall) {
              c.scoreChain(chain, payout);
              if (i === count - 1) {
                phase = "down";
                start = c.tick;
                c.trigger(next, chain);
              }
            }
          }
        } else if (phase === "down") {
          if (k >= resetTicks && clear(c)) {
            phase = "rising";
            start = c.tick;
          }
        } else if (phase === "rising") {
          const f = Math.max(0, 1 - k / rise);
          for (let i = 0; i < count; i++) pose(c, i, f);
          if (k >= rise) phase = "standing";
        }
      },
    };
  },
};
