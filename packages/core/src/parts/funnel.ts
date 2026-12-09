// Funnel: two walls slanting in from a wide mouth to a one-marble neck, so
// marbles that land anywhere across its top leave through one exit.
import { stat, tierStat } from "./catalog.js";
import type { PartBehavior } from "./behavior.js";
import type { ShapeSpec, Vec2 } from "../sim/physics/PhysicsBackend.js";
import { rect, rotateInFootprint } from "./geometry.js";

export const funnelBehavior: PartBehavior = {
  id: "funnel",
  size: (def) => def.footprint,
  validate: () => {},
  build(ctx, def, placed, tier) {
    const { w, h } = def.footprint;
    const t = stat(def, "wallThickness");
    const gap = stat(def, "gapHalfWidth");
    const neck = stat(def, "neckTop");
    const friction = tierStat(def, tier, "friction");
    const restitution = stat(def, "restitution");
    const cx = w / 2;
    const solid = (points: Vec2[]): ShapeSpec => ({
      shape: { kind: "polygon", points: points.map((p) => rotateInFootprint(p, def.footprint, placed.rot)) },
      friction,
      restitution,
    });
    const mirror = (pts: Vec2[]) => pts.map((p) => ({ x: w - p.x, y: p.y })).reverse();
    const slope = [
      { x: 0, y: 0 },
      { x: cx - gap, y: neck },
      { x: cx - gap, y: neck + t },
      { x: 0, y: t },
    ];
    const spout = rect(cx - gap - t, neck, cx - gap, h);
    ctx.addStaticBody([solid(slope), solid(spout), solid(mirror(slope)), solid(mirror(spout))]);
    return {};
  },
};
