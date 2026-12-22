// The player's body: walking, jumping, stairs and collisions against boxes.
// Pure maths with no Three.js or DOM, so it is tested headless. This is outside
// the deterministic Sim: nothing the player's body does touches the machine.
import type { Box } from "./layout.js";

export const RADIUS = 0.28;
export const HEIGHT = 1.75;
const WALK = 3.6;
const RUN = 6.4;
const JUMP = 5.2;
const GRAVITY = 15;
/** Ledges up to this high are walked up without jumping. */
const STEP_UP = 0.32;
/** Longest move per substep, below the thinnest solid plus the body radius. */
const MAX_DT = 1 / 60;
const EPS = 1e-4;

export interface MoveInput {
  /** -1..1 along the view direction and to its right. */
  forward: number;
  right: number;
  run: boolean;
  jump: boolean;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Unit view direction. Yaw 0 looks at the machine (-z); positive yaw turns left, positive pitch looks up. */
export function viewDir(yaw: number, pitch: number): Vec3 {
  const c = Math.cos(pitch);
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
}

export class Player {
  /** Centre of the feet. */
  pos: Vec3;
  vel: Vec3 = { x: 0, y: 0, z: 0 };
  onGround = true;

  constructor(
    at: Vec3,
    public solids: readonly Box[],
    private readonly room: Box,
  ) {
    this.pos = { ...at };
  }

  get speed(): number {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  update(dt: number, input: MoveInput, yaw: number): void {
    let left = Math.min(dt, 0.1);
    while (left > 1e-6) {
      const step = Math.min(left, MAX_DT);
      this.step(step, input, yaw);
      left -= step;
    }
  }

  private step(dt: number, input: MoveInput, yaw: number): void {
    const len = Math.max(1, Math.hypot(input.forward, input.right));
    const speed = (input.run ? RUN : WALK) / len;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const wantX = (-sin * input.forward + cos * input.right) * speed;
    const wantZ = (-cos * input.forward - sin * input.right) * speed;
    // Quick to start and stop on the ground, a little floaty in the air.
    const grip = 1 - Math.exp(-dt * (this.onGround ? 14 : 3));
    this.vel.x += (wantX - this.vel.x) * grip;
    this.vel.z += (wantZ - this.vel.z) * grip;
    if (input.jump && this.onGround) {
      this.vel.y = JUMP;
      this.onGround = false;
    }
    this.slide("x", this.vel.x * dt);
    this.slide("z", this.vel.z * dt);
    this.fall(dt);
  }

  private hits(b: Box): boolean {
    const { x, y, z } = this.pos;
    return x + RADIUS > b.x0 && x - RADIUS < b.x1 && z + RADIUS > b.z0 && z - RADIUS < b.z1 && y + HEIGHT > b.y0 && y < b.y1;
  }

  private slide(axis: "x" | "z", d: number): void {
    this.pos[axis] += d;
    const lo = axis === "x" ? "x0" : "z0";
    const hi = axis === "x" ? "x1" : "z1";
    for (const b of this.solids) {
      if (!this.hits(b)) continue;
      const before = this.pos.y;
      if (this.onGround && b.y1 - before <= STEP_UP) {
        this.pos.y = b.y1 + EPS;
        if (!this.solids.some((o) => this.hits(o))) continue;
        this.pos.y = before;
      }
      this.pos[axis] = d > 0 ? b[lo] - RADIUS - EPS : b[hi] + RADIUS + EPS;
      this.vel[axis] = 0;
    }
    const min = this.room[lo] + RADIUS;
    const max = this.room[hi] - RADIUS;
    this.pos[axis] = Math.min(max, Math.max(min, this.pos[axis]));
  }

  private fall(dt: number): void {
    const wasGrounded = this.onGround;
    this.vel.y -= GRAVITY * dt;
    // Stick to stairs on the way down instead of hopping off every step.
    const reach = wasGrounded && this.vel.y <= 0 ? STEP_UP : 0;
    const from = this.pos.y;
    this.pos.y += Math.min(this.vel.y * dt, 0) - reach + Math.max(this.vel.y * dt, 0);
    this.onGround = false;
    let floor = this.room.y0;
    let ceiling = this.room.y1;
    for (const b of this.solids) {
      if (!this.hits(b)) continue;
      if (this.vel.y <= 0 && b.y1 <= from + EPS * 2) floor = Math.max(floor, b.y1);
      else if (this.vel.y > 0) ceiling = Math.min(ceiling, b.y0);
    }
    if (this.pos.y <= floor + EPS) {
      this.pos.y = floor + (floor > this.room.y0 ? EPS : 0);
      this.vel.y = 0;
      this.onGround = true;
    } else if (this.pos.y + HEIGHT > ceiling) {
      this.pos.y = ceiling - HEIGHT - EPS;
      this.vel.y = 0;
    } else if (reach > 0) {
      this.pos.y = from + this.vel.y * dt; // walked off a real ledge
    }
  }
}
