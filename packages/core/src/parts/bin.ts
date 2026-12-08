// Bin: a U-shaped catcher. A marble entering its sensor pays out and is removed.
import { stat, tierStat } from "./catalog.js";
import type { PartBehavior } from "./behavior.js";
import type { ShapeSpec } from "../sim/physics/PhysicsBackend.js";
import { rect, rotateInFootprint } from "./geometry.js";

const SENSOR = 3; // index of the sensor in the shapes below

export const binBehavior: PartBehavior = {
  id: "bin",
  size: (def) => def.footprint,
  validate: () => {},
  build(ctx, def, placed, tier) {
    const { w, h } = def.footprint;
    const wt = stat(def, "wallThickness");
    const top = stat(def, "wallTop");
    const ft = stat(def, "floorThickness");
    const friction = stat(def, "friction");
    const restitution = stat(def, "restitution");
    const solid = (points: ReturnType<typeof rect>, sensor = false): ShapeSpec => ({
      shape: { kind: "polygon", points: points.map((p) => rotateInFootprint(p, def.footprint, placed.rot)) },
      friction,
      restitution,
      sensor,
    });
    ctx.addStaticBody([
      solid(rect(0, top, wt, h)), // left wall
      solid(rect(w - wt, top, w, h)), // right wall
      solid(rect(0, h - ft, w, h)), // floor
      solid(rect(wt, stat(def, "sensorTop"), w - wt, h - ft), true),
    ]);
    const payout = tierStat(def, tier, "payout");
    return {
      onMarbleContact(c, shape, marble) {
        if (shape === SENSOR) c.payout(marble, payout);
      },
    };
  },
};
