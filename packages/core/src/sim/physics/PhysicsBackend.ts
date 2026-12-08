// The only physics API the rest of core may use. Part behaviors and the Sim
// talk to physics exclusively through this interface; engine types never leak
// out of the adapter folder (packages/core/src/sim/physics/rapier/).
//
// Coordinates: 1 unit = 1 grid cell, +y points DOWN the screen (gravity is +y).
// Angles are radians in the engine's convention: a positive angle turns +x
// toward +y, which reads as clockwise on screen.

export type BodyHandle = number;
export type ColliderHandle = number;

export interface Vec2 {
  x: number;
  y: number;
}

export type ShapeDef =
  | { kind: "circle"; radius: number }
  | { kind: "box"; halfW: number; halfH: number }
  | { kind: "polygon"; points: Vec2[] }; // convex, precomputed in data

export type Quarter = 0 | 1 | 2 | 3;

export interface ShapeSpec {
  shape: ShapeDef;
  /** Offset of the shape's centre (circle, box) or point origin (polygon) from the body origin. */
  offset?: Vec2;
  friction: number;
  restitution: number;
  sensor?: boolean;
}

export interface BodyDef {
  type: "static" | "dynamic" | "kinematic";
  position: Vec2;
  /**
   * No free angles at creation. Adapters apply quarter turns by rotating the
   * shape geometry with exact integer arithmetic (x, y) -> (-y, x) per quarter,
   * never with trig, and report the angle as quarter * PI / 2 plus any motion.
   */
  rotationQuarter: Quarter;
  shapes: ShapeSpec[];
  userData: number; // index of the owning part or marble
}

export interface ContactEvent {
  a: ColliderHandle;
  b: ColliderHandle;
  started: boolean;
}

/** Number of floats per body written by readBodies: x, y, angle, vx, vy. */
export const BODY_STRIDE = 5;

export interface PhysicsBackend {
  readonly name: string; // "rapier-deterministic"
  /** Loads the engine (once per process) and creates an empty world. */
  init(gravity: Vec2): Promise<void>;
  /**
   * Handles are positive integers, assigned in creation order and never reused
   * within one backend instance.
   */
  createBody(def: BodyDef): BodyHandle;
  /** The body's colliders, in the same order as `def.shapes`. */
  colliders(h: BodyHandle): readonly ColliderHandle[];
  removeBody(h: BodyHandle): void;
  setVelocity(h: BodyHandle, v: Vec2): void;
  applyImpulse(h: BodyHandle, impulse: Vec2): void;
  setKinematicTarget(h: BodyHandle, pos: Vec2, angle: number): void;
  /**
   * Hinge (revolute joint) between two bodies at a world-space anchor, measured
   * against the bodies' creation poses, so add hinges before the first step.
   * Limits are the allowed relative angle range in radians.
   */
  addHinge(a: BodyHandle, b: BodyHandle, anchor: Vec2, limits?: [number, number]): number;
  step(dt: number): void; // always 1/60
  /**
   * Contact start/stop events since the last drain, stably sorted by
   * (min handle, max handle) with a < b. Events that involve a removed body are
   * dropped. Sensor overlaps are reported once per entry and once per exit.
   */
  drainContacts(): ContactEvent[];
  /**
   * Writes x, y, angle, vx, vy for every live body in ascending handle order,
   * as far as `out` has room, and returns the number of live bodies.
   */
  readBodies(out: Float64Array): number;
  dispose(): void;
}

export type BackendFactory = () => PhysicsBackend;
