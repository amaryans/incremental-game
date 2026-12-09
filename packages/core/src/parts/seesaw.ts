// Seesaw: a plank on a fulcrum, tilted to one side, with a lip at each end.
// Marbles roll to the low end and wait there. A marble landing on the raised
// end tips the plank, launching whatever waits on the other end. A trigger
// (the last domino of a row) tips it too. config.flip starts it tilted right.
//
// The plank is a kinematic body turned by the behavior between two fixed
// angles from data, so the tip is scripted and identical on every run.
import { stat, tierStat } from "./catalog.js";
import { flipped } from "./behavior.js";
import type { PartBehavior, PartContext } from "./behavior.js";

const LEFT_SENSOR = 4;
const RIGHT_SENSOR = 5;

export const seesawBehavior: PartBehavior = {
  id: "seesaw",
  rotatable: false,
  flippable: true,
  defaults: () => ({ flip: 0 }),
  size: (def) => def.footprint,
  validate(_def, placed) {
    flipped(placed);
  },
  build(ctx, def, placed, tier) {
    const { w, h } = def.footprint;
    const cx = w / 2;
    const pivotY = stat(def, "pivotY");
    const L = stat(def, "plankHalfLength");
    const t = stat(def, "plankThickness");
    const lip = stat(def, "lipHeight");
    const sh = stat(def, "sensorHeight");
    const tilt = stat(def, "tiltRadians");
    const tipTicks = stat(def, "tipTicks");
    const outward = stat(def, "launchOutward");
    const friction = stat(def, "friction");
    const launch = tierStat(def, tier, "launchSpeed");
    const origin = { x: cx, y: pivotY };

    // 0: fulcrum (static). 1: plank, 2-3: lips, 4-5: sensors over each half (kinematic).
    ctx.addStaticBody([
      {
        shape: { kind: "polygon", points: [{ x: cx, y: pivotY + 0.04 }, { x: cx + 0.32, y: h }, { x: cx - 0.32, y: h }] },
        friction,
        restitution: 0,
      },
    ]);
    const box = (halfW: number, halfH: number, x: number, y: number, sensor = false) => ({
      shape: { kind: "box" as const, halfW, halfH },
      offset: { x, y },
      friction,
      restitution: 0,
      sensor,
    });
    const half = (L - 0.1) / 2;
    const plank = ctx.addKinematicBody(origin, [
      box(L, t / 2, 0, -t / 2),
      box(0.05, lip / 2, -L + 0.05, -t - lip / 2),
      box(0.05, lip / 2, L - 0.05, -t - lip / 2),
      box(half, sh / 2, -L + 0.1 + half, -t - sh / 2, true),
      box(half, sh / 2, L - 0.1 - half, -t - sh / 2, true),
    ]);

    // down: which end is low, -1 left or +1 right. A positive angle turns the right end down.
    let down = flipped(placed) ? 1 : -1;
    let angle = 0;
    let from = 0;
    let to = down * tilt;
    let start = -1; // tick the current tip started; the first step settles the rest pose
    let moving = true;
    const on: [Set<number>, Set<number>] = [new Set(), new Set()]; // marbles over the left, right half

    const tip = (c: PartContext, by = 0) => {
      if (moving) return;
      const low = on[down < 0 ? 0 : 1];
      for (const id of [...low].sort((a, b) => a - b)) {
        if (id !== by && c.marble(id)) c.setMarbleVelocity(id, { x: down * launch * outward, y: -launch });
      }
      down = -down;
      from = angle;
      to = down * tilt;
      start = c.tick;
      moving = true;
    };
    return {
      onMarbleContact(c, shape, marble) {
        if (shape !== LEFT_SENSOR && shape !== RIGHT_SENSOR) return;
        const side = shape === LEFT_SENSOR ? -1 : 1;
        on[side < 0 ? 0 : 1].add(marble);
        if (side !== down) tip(c, marble); // landed on the raised end
      },
      onMarbleContactEnd(_c, shape, marble) {
        if (shape === LEFT_SENSOR) on[0].delete(marble);
        else if (shape === RIGHT_SENSOR) on[1].delete(marble);
      },
      onTrigger(c) {
        tip(c);
      },
      beforeStep(c) {
        if (!moving) return;
        const k = start < 0 ? tipTicks : c.tick - start;
        angle = k >= tipTicks ? to : from + ((to - from) * k) / tipTicks;
        c.setBodyPose(plank, origin, angle);
        if (k >= tipTicks) moving = false;
      },
    };
  },
};
