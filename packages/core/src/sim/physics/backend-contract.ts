// Shared contract every PhysicsBackend must pass. A new engine is ready when
// it passes this suite and regenerates (human-checked) golden replays.
// Run it from a test file: describeBackendContract("rapier", () => new RapierBackend()).
import { describe, expect, it } from "vitest";
import { BODY_STRIDE } from "./PhysicsBackend.js";
import type { BackendFactory, BodyHandle, PhysicsBackend, Vec2 } from "./PhysicsBackend.js";

const DT = 1 / 60;
const GRAVITY: Vec2 = { x: 0, y: 20 };

async function world(factory: BackendFactory, gravity: Vec2 = GRAVITY): Promise<PhysicsBackend> {
  const b = factory();
  await b.init(gravity);
  return b;
}

function read(b: PhysicsBackend): Float64Array {
  const n = b.readBodies(new Float64Array(0));
  const out = new Float64Array(n * BODY_STRIDE);
  b.readBodies(out);
  return out;
}

/** State of the i-th live body (ascending handle order). */
function bodyAt(b: PhysicsBackend, i: number) {
  const s = read(b);
  const o = i * BODY_STRIDE;
  const [x = NaN, y = NaN, angle = NaN, vx = NaN, vy = NaN] = s.subarray(o, o + BODY_STRIDE);
  return { x, y, angle, vx, vy };
}

function floor(b: PhysicsBackend, y: number, restitution = 0): BodyHandle {
  return b.createBody({
    type: "static",
    position: { x: 0, y },
    rotationQuarter: 0,
    shapes: [{ shape: { kind: "box", halfW: 10, halfH: 0.5 }, friction: 0.5, restitution }],
    userData: 0,
  });
}

function ball(b: PhysicsBackend, pos: Vec2, restitution = 0): BodyHandle {
  return b.createBody({
    type: "dynamic",
    position: pos,
    rotationQuarter: 0,
    shapes: [{ shape: { kind: "circle", radius: 0.2 }, friction: 0.1, restitution }],
    userData: 1,
  });
}

/** Sorted collider pair of two single-shape bodies, as drainContacts reports it. */
function pairOf(b: PhysicsBackend, h1: BodyHandle, h2: BodyHandle): { a: number; b: number } {
  const [c1 = -1] = b.colliders(h1);
  const [c2 = -1] = b.colliders(h2);
  return { a: Math.min(c1, c2), b: Math.max(c1, c2) };
}

export function describeBackendContract(label: string, factory: BackendFactory): void {
  describe(`PhysicsBackend contract: ${label}`, () => {
    it("assigns increasing handles and reads bodies in handle order", async () => {
      const b = await world(factory);
      const h1 = floor(b, 5);
      const h2 = ball(b, { x: 1, y: 0 });
      const h3 = ball(b, { x: 2, y: 0 });
      expect(h1).toBeGreaterThan(0);
      expect(h2).toBeGreaterThan(h1);
      expect(h3).toBeGreaterThan(h2);
      expect(b.colliders(h2)).toHaveLength(1);
      b.removeBody(h2);
      expect(b.readBodies(new Float64Array(0))).toBe(2);
      expect(bodyAt(b, 1).x).toBeCloseTo(2, 5);
      const h4 = ball(b, { x: 3, y: 0 });
      expect(h4).toBeGreaterThan(h3);
      b.dispose();
    });

    it("lets a falling body land and come to rest on a floor", async () => {
      const b = await world(factory);
      floor(b, 5.5); // top surface at y = 5
      ball(b, { x: 0, y: 0 });
      for (let i = 0; i < 180; i++) b.step(DT);
      const s = bodyAt(b, 1);
      expect(s.y).toBeCloseTo(5 - 0.2, 1);
      expect(Math.abs(s.vy)).toBeLessThan(0.05);
      b.dispose();
    });

    it("falls with the requested gravity", async () => {
      const b = await world(factory);
      ball(b, { x: 0, y: 0 });
      for (let i = 0; i < 60; i++) b.step(DT);
      const s = bodyAt(b, 0);
      expect(s.vy).toBeCloseTo(20, 0);
      expect(s.y).toBeGreaterThan(9);
      expect(s.y).toBeLessThan(11);
      b.dispose();
    });

    it("bounces to roughly restitution squared of the drop height", async () => {
      const b = await world(factory);
      const e = 0.8;
      floor(b, 10.5, e); // top at y = 10
      ball(b, { x: 0, y: 5 }, e); // ball bottom 4.8 above the floor
      let peak = Infinity;
      let bounced = false;
      for (let i = 0; i < 240; i++) {
        b.step(DT);
        const s = bodyAt(b, 1);
        if (s.vy < 0) bounced = true;
        if (bounced) peak = Math.min(peak, s.y);
        if (bounced && s.vy > 0) break;
      }
      const reboundHeight = 10 - 0.2 - peak;
      expect(reboundHeight).toBeGreaterThan(4.8 * e * e * 0.8);
      expect(reboundHeight).toBeLessThan(4.8 * e * e * 1.2);
      b.dispose();
    });

    it("rotates shapes by exact quarter turns", async () => {
      const b = await world(factory, { x: 0, y: 0 });
      // A 2 x 0.2 bar turned one quarter becomes a 0.2 x 2 post.
      const post = b.createBody({
        type: "static",
        position: { x: 0, y: 0 },
        rotationQuarter: 1,
        shapes: [{ shape: { kind: "box", halfW: 1, halfH: 0.1 }, friction: 0, restitution: 0, sensor: true }],
        userData: 0,
      });
      expect(bodyAt(b, 0).angle).toBe(Math.PI / 2);
      // A ball at (0, 0.8) overlaps the post but would miss the unrotated bar.
      const probe = ball(b, { x: 0, y: 0.8 });
      b.step(DT);
      const events = b.drainContacts();
      expect(events).toContainEqual({ ...pairOf(b, post, probe), started: true });
      b.dispose();
    });

    it("fires a sensor once per entry and once per exit", async () => {
      const b = await world(factory);
      const sensor = b.createBody({
        type: "static",
        position: { x: 0, y: 3 },
        rotationQuarter: 0,
        shapes: [{ shape: { kind: "box", halfW: 1, halfH: 0.5 }, friction: 0, restitution: 0, sensor: true }],
        userData: 0,
      });
      const m = ball(b, { x: 0, y: 0 });
      const all = [];
      for (let i = 0; i < 90; i++) {
        b.step(DT);
        all.push(...b.drainContacts());
      }
      const p = pairOf(b, sensor, m);
      expect(all.filter((e) => e.a === p.a && e.b === p.b)).toEqual([
        { ...p, started: true },
        { ...p, started: false },
      ]);
      b.dispose();
    });

    it("drops contact events for removed bodies", async () => {
      const b = await world(factory);
      floor(b, 0.5);
      const m = ball(b, { x: 0, y: -0.2 });
      b.step(DT);
      b.drainContacts();
      b.removeBody(m);
      b.step(DT);
      const mc = new Set(b.colliders(m));
      expect(b.drainContacts().filter((e) => mc.has(e.a) || mc.has(e.b))).toEqual([]);
      b.dispose();
    });

    it("applies velocity and impulse", async () => {
      const b = await world(factory, { x: 0, y: 0 });
      const m = ball(b, { x: 0, y: 0 });
      b.setVelocity(m, { x: 3, y: 0 });
      b.step(DT);
      expect(bodyAt(b, 0).vx).toBeCloseTo(3, 5);
      b.applyImpulse(m, { x: 0, y: 1 });
      b.step(DT);
      expect(bodyAt(b, 0).vy).toBeGreaterThan(0);
      b.dispose();
    });

    it("moves kinematic bodies to their target", async () => {
      const b = await world(factory);
      const k = b.createBody({
        type: "kinematic",
        position: { x: 0, y: 0 },
        rotationQuarter: 0,
        shapes: [{ shape: { kind: "box", halfW: 0.5, halfH: 0.1 }, friction: 0.5, restitution: 0 }],
        userData: 0,
      });
      b.setKinematicTarget(k, { x: 1, y: -1 }, 0.5);
      b.step(DT);
      const s = bodyAt(b, 0);
      expect(s.x).toBeCloseTo(1, 4);
      expect(s.y).toBeCloseTo(-1, 4);
      expect(s.angle).toBeCloseTo(0.5, 4);
      b.dispose();
    });

    it("holds hinge limits", async () => {
      const b = await world(factory);
      const anchor = floor(b, -5);
      // A 2-unit plank hinged at its left end, which gravity swings down.
      const plank = b.createBody({
        type: "dynamic",
        position: { x: 1, y: 0 },
        rotationQuarter: 0,
        shapes: [{ shape: { kind: "box", halfW: 1, halfH: 0.1 }, friction: 0.5, restitution: 0 }],
        userData: 1,
      });
      b.addHinge(anchor, plank, { x: 0, y: 0 }, [-0.3, 0.3]);
      let maxAngle = 0;
      for (let i = 0; i < 240; i++) {
        b.step(DT);
        maxAngle = Math.max(maxAngle, Math.abs(bodyAt(b, 1).angle));
      }
      expect(maxAngle).toBeGreaterThan(0.2);
      expect(maxAngle).toBeLessThan(0.3 + 0.05);
      // The hinged end stays at the anchor.
      const s = bodyAt(b, 1);
      expect(s.x).toBeLessThan(1.01);
      b.dispose();
    });

    it("is bit-for-bit repeatable across fresh worlds", async () => {
      const run = async () => {
        const b = await world(factory);
        floor(b, 6, 0.3);
        for (let i = 0; i < 20; i++) ball(b, { x: (i % 5) * 0.37, y: -i * 0.5 }, 0.3);
        for (let i = 0; i < 300; i++) b.step(DT);
        const s = read(b);
        b.dispose();
        return Array.from(s);
      };
      expect(await run()).toEqual(await run());
    });
  });
}
