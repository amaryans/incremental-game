// Bumper: a round post that kicks marbles away from its centre, faster than
// they arrived (restitution > 1, clamped), and pays a coin per hit with a
// cooldown. The kick is set by the behavior, not left to the engine, so it is
// the same on every backend. Kicks always lean at least minSideways off
// vertical (alternating sides for a dead-centre hit), so marbles never balance
// on top of a bumper.
import { stat, tierStat } from "./catalog.js";
import type { PartBehavior } from "./behavior.js";

export const bumperBehavior: PartBehavior = {
  id: "bumper",
  rotatable: false,
  size: (def) => def.footprint,
  validate: () => {},
  build(ctx, def, placed, tier) {
    const r = stat(def, "radius");
    const centre = { x: def.footprint.w / 2, y: def.footprint.h / 2 };
    const world = { x: placed.x + centre.x, y: placed.y + centre.y };
    ctx.addStaticBody([{ shape: { kind: "circle", radius: r }, offset: centre, friction: stat(def, "friction"), restitution: 0 }]);
    const restitution = stat(def, "restitution");
    const minKick = stat(def, "minKick");
    const maxKick = stat(def, "maxKick");
    const cooldown = stat(def, "cooldownTicks");
    const payout = tierStat(def, tier, "payout");
    const minSide = stat(def, "minSideways");
    let lastPaid = -cooldown;
    let hits = 0;
    return {
      onMarbleContact(c, _shape, marble) {
        const m = c.marble(marble);
        if (!m) return;
        let dx = m.x - world.x;
        let dy = m.y - world.y;
        let len = Math.sqrt(dx * dx + dy * dy);
        if (len < 1e-9) {
          dx = 0;
          dy = -1;
          len = 1;
        }
        hits++;
        if (Math.abs(dx / len) < minSide) {
          const side = dx > 1e-9 ? 1 : dx < -1e-9 ? -1 : hits % 2 === 0 ? 1 : -1;
          const up = Math.sqrt(1 - minSide * minSide);
          dx = side * minSide;
          dy = dy <= 0 ? -up : up;
          len = 1;
        }
        const speed = Math.min(maxKick, Math.max(minKick, Math.sqrt(m.vx * m.vx + m.vy * m.vy) * restitution));
        c.setMarbleVelocity(marble, { x: (dx / len) * speed, y: (dy / len) * speed });
        if (c.tick - lastPaid >= cooldown) {
          lastPaid = c.tick;
          c.score(marble, payout);
        }
      },
    };
  },
};
