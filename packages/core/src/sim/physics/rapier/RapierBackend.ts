// PhysicsBackend on Rapier's cross-platform deterministic build. This folder is
// the only place in the repo allowed to import @dimforge/* (enforced by lint).
import RAPIER from "@dimforge/rapier2d-deterministic-compat";
import { BODY_STRIDE } from "../PhysicsBackend.js";
import type {
  BodyDef,
  BodyHandle,
  ColliderHandle,
  ContactEvent,
  PhysicsBackend,
  Quarter,
  ShapeDef,
  Vec2,
} from "../PhysicsBackend.js";

type World = InstanceType<typeof RAPIER.World>;
type RigidBody = ReturnType<World["createRigidBody"]>;
type EventQueue = InstanceType<typeof RAPIER.EventQueue>;
type ColliderDesc = InstanceType<typeof RAPIER.ColliderDesc>;

let engineReady: Promise<void> | undefined;

/** Loads the WASM module once per process. */
function loadEngine(): Promise<void> {
  engineReady ??= RAPIER.init();
  return engineReady;
}

const HALF_PI = Math.PI / 2;

/** Exact quarter-turn rotation: (x, y) -> (-y, x) per quarter. No trig. */
function rotateQuarter(v: Vec2, q: Quarter): Vec2 {
  switch (q) {
    case 0:
      return { x: v.x, y: v.y };
    case 1:
      return { x: -v.y, y: v.x };
    case 2:
      return { x: -v.x, y: -v.y };
    case 3:
      return { x: v.y, y: -v.x };
  }
}

interface BodyEntry {
  body: RigidBody;
  quarter: Quarter;
  colliders: ColliderHandle[];
}

export class RapierBackend implements PhysicsBackend {
  readonly name = "rapier-deterministic";

  private world: World | undefined;
  private events: EventQueue | undefined;
  private readonly bodies = new Map<BodyHandle, BodyEntry>(); // insertion = ascending handle order
  private readonly colliderByRapier = new Map<number, ColliderHandle>();
  private nextBody = 1;
  private nextCollider = 1;
  private nextJoint = 1;

  async init(gravity: Vec2): Promise<void> {
    await loadEngine();
    this.dispose();
    const world = new RAPIER.World({ x: gravity.x, y: gravity.y });
    world.timestep = 1 / 60;
    this.world = world;
    this.events = new RAPIER.EventQueue(true);
  }

  private get w(): World {
    if (!this.world) throw new Error("RapierBackend used before init()");
    return this.world;
  }

  private entry(h: BodyHandle): BodyEntry {
    const e = this.bodies.get(h);
    if (!e) throw new Error(`Unknown body handle ${h}`);
    return e;
  }

  private colliderDesc(shape: ShapeDef, q: Quarter, offset: Vec2): ColliderDesc {
    const o = rotateQuarter(offset, q);
    let desc: ColliderDesc | null;
    switch (shape.kind) {
      case "circle":
        desc = RAPIER.ColliderDesc.ball(shape.radius);
        break;
      case "box":
        desc =
          q % 2 === 0
            ? RAPIER.ColliderDesc.cuboid(shape.halfW, shape.halfH)
            : RAPIER.ColliderDesc.cuboid(shape.halfH, shape.halfW);
        break;
      case "polygon": {
        const pts = new Float32Array(shape.points.length * 2);
        shape.points.forEach((p, i) => {
          const r = rotateQuarter(p, q);
          pts[i * 2] = r.x;
          pts[i * 2 + 1] = r.y;
        });
        desc = RAPIER.ColliderDesc.convexHull(pts);
        break;
      }
    }
    if (!desc) throw new Error(`Invalid ${shape.kind} shape`);
    return desc.setTranslation(o.x, o.y);
  }

  createBody(def: BodyDef): BodyHandle {
    const w = this.w;
    const desc =
      def.type === "static"
        ? RAPIER.RigidBodyDesc.fixed()
        : def.type === "dynamic"
          ? RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true)
          : RAPIER.RigidBodyDesc.kinematicPositionBased();
    desc.setTranslation(def.position.x, def.position.y);
    const body = w.createRigidBody(desc);
    const handle = this.nextBody++;
    body.userData = def.userData;
    const colliders: ColliderHandle[] = [];
    for (const s of def.shapes) {
      const cd = this.colliderDesc(s.shape, def.rotationQuarter, s.offset ?? { x: 0, y: 0 })
        .setFriction(s.friction)
        .setRestitution(s.restitution)
        .setSensor(s.sensor ?? false)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
      const collider = w.createCollider(cd, body);
      const ch = this.nextCollider++;
      this.colliderByRapier.set(collider.handle, ch);
      colliders.push(ch);
    }
    this.bodies.set(handle, { body, quarter: def.rotationQuarter, colliders });
    return handle;
  }

  colliders(h: BodyHandle): readonly ColliderHandle[] {
    return this.bodies.get(h)?.colliders ?? [];
  }

  removeBody(h: BodyHandle): void {
    const e = this.entry(h);
    for (let i = 0; i < e.body.numColliders(); i++) {
      this.colliderByRapier.delete(e.body.collider(i).handle);
    }
    this.w.removeRigidBody(e.body);
    this.bodies.delete(h);
  }

  setVelocity(h: BodyHandle, v: Vec2): void {
    this.entry(h).body.setLinvel({ x: v.x, y: v.y }, true);
  }

  applyImpulse(h: BodyHandle, impulse: Vec2): void {
    this.entry(h).body.applyImpulse({ x: impulse.x, y: impulse.y }, true);
  }

  setKinematicTarget(h: BodyHandle, pos: Vec2, angle: number): void {
    const e = this.entry(h);
    e.body.setNextKinematicTranslation({ x: pos.x, y: pos.y });
    e.body.setNextKinematicRotation(angle - e.quarter * HALF_PI);
  }

  addHinge(a: BodyHandle, b: BodyHandle, anchor: Vec2, limits?: [number, number]): number {
    const ea = this.entry(a);
    const eb = this.entry(b);
    // Local anchors from the creation poses (shapes are pre-rotated, so the
    // engine body angle is 0 at creation).
    const pa = ea.body.translation();
    const pb = eb.body.translation();
    const params = RAPIER.JointData.revolute(
      { x: anchor.x - pa.x, y: anchor.y - pa.y },
      { x: anchor.x - pb.x, y: anchor.y - pb.y },
    );
    const joint = this.w.createImpulseJoint(params, ea.body, eb.body, true);
    if (limits) (joint as InstanceType<typeof RAPIER.RevoluteImpulseJoint>).setLimits(limits[0], limits[1]);
    return this.nextJoint++;
  }

  step(dt: number): void {
    const w = this.w;
    w.timestep = dt;
    w.step(this.events);
  }

  drainContacts(): ContactEvent[] {
    const out: ContactEvent[] = [];
    this.events?.drainCollisionEvents((h1, h2, started) => {
      const c1 = this.colliderByRapier.get(h1);
      const c2 = this.colliderByRapier.get(h2);
      if (c1 === undefined || c2 === undefined) return; // a removed body
      out.push({ a: Math.min(c1, c2), b: Math.max(c1, c2), started });
    });
    // Stable sort keeps start/stop order within a pair.
    return out.sort((x, y) => x.a - y.a || x.b - y.b);
  }

  readBodies(out: Float64Array): number {
    let i = 0;
    for (const e of this.bodies.values()) {
      const o = i * BODY_STRIDE;
      if (o + BODY_STRIDE <= out.length) {
        const t = e.body.translation();
        const v = e.body.linvel();
        out[o] = t.x;
        out[o + 1] = t.y;
        out[o + 2] = e.body.rotation() + e.quarter * HALF_PI;
        out[o + 3] = v.x;
        out[o + 4] = v.y;
      }
      i++;
    }
    return i;
  }

  dispose(): void {
    this.events?.free();
    this.world?.free();
    this.events = undefined;
    this.world = undefined;
    this.bodies.clear();
    this.colliderByRapier.clear();
  }
}
