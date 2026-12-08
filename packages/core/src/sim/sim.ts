// The Sim: fixed 60 Hz loop over a PhysicsBackend. Never imports an engine.
import { PART_BEHAVIORS } from "../parts/index.js";
import { SIM_CONFIG, partDef, stat } from "../parts/catalog.js";
import type { PartContext, PartInstance } from "../parts/behavior.js";
import { rotatedSize } from "../parts/geometry.js";
import { Rng } from "../rng.js";
import { must } from "../util.js";
import type { LoadOptions, Machine, MarbleState, PartDef, PlacedPart, RunResult, Sim, SimEvent, Snapshot } from "../types.js";
import { TICKS_PER_SECOND } from "../types.js";
import { hashFloat64 } from "./hash.js";
import { BODY_STRIDE } from "./physics/PhysicsBackend.js";
import type { BackendFactory, BodyHandle, ColliderHandle, PhysicsBackend, ShapeSpec, Vec2 } from "./physics/PhysicsBackend.js";

const DT = 1 / TICKS_PER_SECOND;

interface Marble {
  id: number;
  body: BodyHandle;
  value: number;
  payouts: number;
}

type Owner = { kind: "part"; part: number; shape: number } | { kind: "marble"; id: number };

interface LoadedPart {
  index: number; // index into machine.parts
  placed: PlacedPart;
  def: PartDef;
  instance: PartInstance;
}

/** Validates a machine and returns its part indexes in stable creation order. */
export function validateMachine(machine: Machine): number[] {
  const { w, h } = machine.grid;
  if (machine.version !== 1) throw new Error(`Unsupported machine version ${String(machine.version)}`);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) throw new Error("Grid size must be positive integers");
  const occupied = new Map<number, number>();
  let sources = 0;
  machine.parts.forEach((p, i) => {
    const where = `${p.part} at (${p.x}, ${p.y})`;
    const behavior = PART_BEHAVIORS.get(p.part);
    if (!behavior) throw new Error(`Unknown part "${p.part}"`);
    const def = partDef(p.part);
    if (!Number.isInteger(p.x) || !Number.isInteger(p.y)) throw new Error(`${where}: position must be whole cells`);
    if (p.rot !== 0 && p.rot !== 1 && p.rot !== 2 && p.rot !== 3) throw new Error(`${where}: rot must be 0-3`);
    behavior.validate(def, p);
    const size = rotatedSize(behavior.size(def, p), p.rot);
    if (p.x < 0 || p.y < 0 || p.x + size.w > w || p.y + size.h > h) throw new Error(`${where}: outside the grid`);
    for (let y = p.y; y < p.y + size.h; y++) {
      for (let x = p.x; x < p.x + size.w; x++) {
        const other = occupied.get(y * w + x);
        if (other !== undefined) throw new Error(`${where}: overlaps part ${other} at (${x}, ${y})`);
        occupied.set(y * w + x, i);
      }
    }
    if (p.part === "source") sources++;
  });
  if (sources > 1) throw new Error("A machine may have only one Marble Source");
  // Stable order: grid position (row, then column), then part id, then listing.
  return machine.parts
    .map((p, i) => ({ p, i }))
    .sort(({ p: pa, i: a }, { p: pb, i: b }) => {
      return pa.y - pb.y || pa.x - pb.x || (pa.part < pb.part ? -1 : pa.part > pb.part ? 1 : 0) || a - b;
    })
    .map(({ i }) => i);
}

class SimImpl implements Sim, PartContext {
  private physics: PhysicsBackend | undefined;
  private machine: Machine = { version: 1, grid: { w: 0, h: 0 }, parts: [] };
  private parts: LoadedPart[] = [];
  private rng = new Rng(0);
  private tickNo = 0;
  private coins = 0;
  private payouts = 0;
  private maxCombo = 0;
  private nextMarbleId = 1;
  private readonly marbles = new Map<number, Marble>(); // ascending id
  private readonly live: BodyHandle[] = []; // ascending handle order, mirrors readBodies
  private readonly owners = new Map<ColliderHandle, Owner>();
  private readonly toRemove = new Set<number>();
  private events: SimEvent[] = [];
  private buffer = new Float64Array(0);
  private currentPart = -1;

  constructor(private readonly makeBackend: BackendFactory) {}

  /** Seeded PRNG for part behaviors that need randomness (none in milestone 1). */
  // (part of PartContext)
  get random(): Rng {
    return this.rng;
  }

  async load(machine: Machine, seed: number, options: LoadOptions = {}): Promise<void> {
    const order = validateMachine(machine);
    this.dispose();
    const backend = this.makeBackend();
    await backend.init(SIM_CONFIG.gravity);
    this.physics = backend;
    this.machine = machine;
    this.rng = new Rng(seed);
    this.tickNo = 0;
    this.coins = 0;
    this.payouts = 0;
    this.maxCombo = 0;
    this.nextMarbleId = 1;
    this.parts = [];
    for (const index of order) {
      const placed = must(machine.parts[index], "placed part");
      const def = partDef(placed.part);
      const behavior = must(PART_BEHAVIORS.get(placed.part), "part behavior");
      this.currentPart = index;
      const instance = behavior.build(this, def, placed, options.tiers?.[placed.part] ?? 1);
      this.parts.push({ index, placed, def, instance });
    }
    this.currentPart = -1;
  }

  private get b(): PhysicsBackend {
    if (!this.physics) throw new Error("Sim used before load()");
    return this.physics;
  }

  // PartContext, handed to part behaviors.
  get backend(): PhysicsBackend {
    return this.b;
  }

  get tick(): number {
    return this.tickNo;
  }

  get liveMarbles(): number {
    return this.marbles.size;
  }

  private track(body: BodyHandle, owner: (shape: number) => Owner): void {
    this.live.push(body);
    this.b.colliders(body).forEach((c, i) => this.owners.set(c, owner(i)));
  }

  addStaticBody(shapes: ShapeSpec[]): BodyHandle {
    const part = this.currentPart;
    const placed = must(this.machine.parts[part], "placed part");
    // Shapes are in footprint-local cells, already rotated by the behavior.
    const position = { x: placed.x, y: placed.y };
    const body = this.b.createBody({ type: "static", position, rotationQuarter: 0, shapes, userData: part });
    this.track(body, (shape) => ({ kind: "part", part, shape }));
    return body;
  }

  spawnMarble(at: Vec2, value: number): number {
    if (this.marbles.size >= SIM_CONFIG.maxActiveMarbles) return 0;
    const def = partDef("source");
    const id = this.nextMarbleId++;
    const body = this.b.createBody({
      type: "dynamic",
      position: { x: at.x, y: at.y },
      rotationQuarter: 0,
      shapes: [
        {
          shape: { kind: "circle", radius: stat(def, "marbleRadius") },
          friction: stat(def, "marbleFriction"),
          restitution: stat(def, "marbleRestitution"),
        },
      ],
      userData: id,
    });
    this.track(body, () => ({ kind: "marble", id }));
    this.marbles.set(id, { id, body, value, payouts: 0 });
    this.events.push({ type: "spawn", tick: this.tickNo, part: this.currentPart, marble: id });
    return id;
  }

  payout(id: number, binValue: number): void {
    const m = this.marbles.get(id);
    if (!m || this.toRemove.has(id)) return;
    // Payout = bin value x marble value x combo multiplier (combos arrive in M3).
    const amount = binValue * m.value;
    m.payouts++;
    this.coins += amount;
    this.payouts++;
    this.maxCombo = Math.max(this.maxCombo, m.payouts);
    this.events.push({ type: "payout", tick: this.tickNo, part: this.currentPart, marble: id, amount, combo: m.payouts });
    this.toRemove.add(id);
  }

  private removeMarble(id: number): void {
    const m = this.marbles.get(id);
    if (!m) return;
    for (const c of this.b.colliders(m.body)) this.owners.delete(c);
    this.b.removeBody(m.body);
    this.live.splice(this.liveIndex(m.body), 1);
    this.marbles.delete(id);
  }

  private readAll(): Float64Array {
    const n = this.b.readBodies(this.buffer);
    if (n * BODY_STRIDE !== this.buffer.length) {
      this.buffer = new Float64Array(n * BODY_STRIDE);
      this.b.readBodies(this.buffer);
    }
    return this.buffer;
  }

  /** Position of a body in `live` (ascending handles), by binary search. */
  private liveIndex(body: BodyHandle): number {
    let lo = 0;
    let hi = this.live.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const h = must(this.live[mid], "live body");
      if (h === body) return mid;
      if (h < body) lo = mid + 1;
      else hi = mid - 1;
    }
    throw new Error(`Internal error: body ${body} is not live`);
  }

  private marbleState(state: Float64Array, m: Marble): MarbleState {
    const o = this.liveIndex(m.body) * BODY_STRIDE;
    const [x = NaN, y = NaN, angle = NaN, vx = NaN, vy = NaN] = state.subarray(o, o + BODY_STRIDE);
    return { id: m.id, x, y, angle, vx, vy };
  }

  step(): void {
    const b = this.b;
    for (const p of this.parts) {
      this.currentPart = p.index;
      p.instance.beforeStep?.(this);
    }
    this.currentPart = -1;

    b.step(DT);

    for (const e of b.drainContacts()) {
      if (!e.started) continue;
      const oa = this.owners.get(e.a);
      const ob = this.owners.get(e.b);
      if (!oa || !ob) continue;
      const [part, marble] = oa.kind === "part" ? [oa, ob] : [ob, oa];
      if (part.kind !== "part" || marble.kind !== "marble") continue;
      const loaded = this.parts.find((p) => p.index === part.part);
      this.currentPart = part.part;
      loaded?.instance.onMarbleContact?.(this, part.shape, marble.id);
    }
    this.currentPart = -1;

    for (const id of [...this.toRemove].sort((x, y) => x - y)) this.removeMarble(id);
    this.toRemove.clear();

    // Marbles that leave the grid (plus a margin) are lost.
    const state = this.readAll();
    const margin = SIM_CONFIG.despawnMarginCells;
    const { w, h } = this.machine.grid;
    const lost: number[] = [];
    for (const m of this.marbles.values()) {
      const { x, y } = this.marbleState(state, m);
      if (y > h + margin || x < -margin || x > w + margin) lost.push(m.id);
    }
    for (const id of lost) {
      this.removeMarble(id);
      this.events.push({ type: "lost", tick: this.tickNo, marble: id });
    }

    this.tickNo++;
  }

  snapshot(): Snapshot {
    const state = this.readAll();
    const marbles: MarbleState[] = [];
    for (const m of this.marbles.values()) {
      marbles.push(this.marbleState(state, m));
    }
    return { tick: this.tickNo, coins: this.coins, marbles };
  }

  drainEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  result(): RunResult {
    const state = this.readAll();
    // Tick, body count, then x, y, angle, vx, vy of every body in handle order.
    const values = [this.tickNo, this.live.length, ...state];
    return { ticks: this.tickNo, coins: this.coins, maxCombo: this.maxCombo, payouts: this.payouts, hash: hashFloat64(values) };
  }

  dispose(): void {
    this.physics?.dispose();
    this.physics = undefined;
    this.parts = [];
    this.marbles.clear();
    this.live.length = 0;
    this.owners.clear();
    this.toRemove.clear();
    this.events = [];
  }
}

export function createSim(makeBackend: BackendFactory): Sim {
  return new SimImpl(makeBackend);
}

/** Loads a machine, runs it for `ticks` ticks and returns the result. */
export async function runMachine(machine: Machine, seed: number, ticks: number, makeBackend: BackendFactory, options: LoadOptions = {}): Promise<RunResult> {
  const sim = createSim(makeBackend);
  try {
    await sim.load(machine, seed, options);
    for (let i = 0; i < ticks; i++) sim.step();
    return sim.result();
  } finally {
    sim.dispose();
  }
}
