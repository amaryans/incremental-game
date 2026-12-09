// The Sim: fixed 60 Hz loop over a PhysicsBackend. Never imports an engine.
import { PART_BEHAVIORS } from "../parts/index.js";
import { SIM_CONFIG, partDef, stat } from "../parts/catalog.js";
import type { PartContext, PartInstance } from "../parts/behavior.js";
import { checkPart, partBounds } from "../parts/placement.js";
import { comboMultiplier } from "../economy/combo.js";
import { Rng } from "../rng.js";
import { must } from "../util.js";
import type { LoadOptions, Machine, MarbleState, PartBodyState, PartDef, PlacedPart, RunResult, Sim, SimEvent, Snapshot } from "../types.js";
import { TICKS_PER_SECOND } from "../types.js";
import { hashFloat64 } from "./hash.js";
import { BODY_STRIDE } from "./physics/PhysicsBackend.js";
import type { BackendFactory, BodyHandle, ColliderHandle, PhysicsBackend, ShapeSpec, Vec2 } from "./physics/PhysicsBackend.js";

const DT = 1 / TICKS_PER_SECOND;

interface Marble {
  id: number;
  body: BodyHandle;
  value: number;
  /** Combo chain this marble's payouts go to (its own id). */
  chain: number;
}

interface Chain {
  last: number; // tick of the latest payout
  count: number; // payouts so far
}

interface Mover {
  part: number; // index into machine.parts
  body: number; // which of the part's moving bodies
  handle: BodyHandle;
}

type Owner = { kind: "part"; part: number; shape: number } | { kind: "marble"; id: number };

interface LoadedPart {
  index: number; // index into machine.parts
  placed: PlacedPart;
  def: PartDef;
  instance: PartInstance;
}

/** Validates a machine and returns its part indexes in stable creation order. */
export function validateMachine(machine: Machine, options: Pick<LoadOptions, "maxSources"> = {}): number[] {
  const { w, h } = machine.grid;
  if (machine.version !== 1) throw new Error(`Unsupported machine version ${String(machine.version)}`);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) throw new Error("Grid size must be positive integers");
  const occupied = new Map<number, number>();
  let sources = 0;
  machine.parts.forEach((p, i) => {
    const r = checkPart(machine.grid, p);
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const other = occupied.get(y * w + x);
        if (other !== undefined) throw new Error(`${p.part} at (${p.x}, ${p.y}): overlaps part ${other} at (${x}, ${y})`);
        occupied.set(y * w + x, i);
      }
    }
    if (p.part === "source") sources++;
  });
  const maxSources = options.maxSources ?? 1;
  if (sources > maxSources) throw new Error(maxSources === 1 ? "A machine may have only one Marble Source" : `At most ${maxSources} Marble Sources`);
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
  private byIndex: (LoadedPart | undefined)[] = [];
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
  private currentShape = 0; // next shape index for the part being built
  private stateFresh = false;
  private readonly chains = new Map<number, Chain>();
  private nextChain = -1; // chains with no marble count down from -1
  private movers: Mover[] = [];
  private cells = new Map<number, LoadedPart>(); // grid cell -> part covering it

  constructor(private readonly makeBackend: BackendFactory) {}

  /** Seeded PRNG for part behaviors that need randomness (none in milestone 1). */
  // (part of PartContext)
  get random(): Rng {
    return this.rng;
  }

  async load(machine: Machine, seed: number, options: LoadOptions = {}): Promise<void> {
    const order = validateMachine(machine, options);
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
    this.nextChain = -1;
    this.parts = [];
    for (const index of order) {
      const placed = must(machine.parts[index], "placed part");
      const def = partDef(placed.part);
      const behavior = must(PART_BEHAVIORS.get(placed.part), "part behavior");
      this.currentPart = index;
      this.currentShape = 0;
      const instance = behavior.build(this, def, placed, options.tiers?.[placed.part] ?? 1);
      const loaded = { index, placed, def, instance };
      this.parts.push(loaded);
      this.byIndex[index] = loaded;
      const r = partBounds(placed);
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) this.cells.set(y * machine.grid.w + x, loaded);
    }
    this.currentPart = -1;
    this.stateFresh = false;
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

  private get building(): PlacedPart {
    return must(this.machine.parts[this.currentPart], "placed part (bodies are created only while building)");
  }

  private addPartBody(type: "static" | "kinematic", origin: Vec2, shapes: ShapeSpec[]): BodyHandle {
    const part = this.currentPart;
    const placed = this.building;
    // Shapes are in footprint-local cells, already rotated by the behavior.
    const position = { x: placed.x + origin.x, y: placed.y + origin.y };
    const body = this.b.createBody({ type, position, rotationQuarter: 0, shapes, userData: part });
    const first = this.currentShape;
    this.currentShape += shapes.length;
    this.track(body, (shape) => ({ kind: "part", part, shape: first + shape }));
    return body;
  }

  addStaticBody(shapes: ShapeSpec[]): BodyHandle {
    return this.addPartBody("static", { x: 0, y: 0 }, shapes);
  }

  addKinematicBody(origin: Vec2, shapes: ShapeSpec[]): BodyHandle {
    const handle = this.addPartBody("kinematic", origin, shapes);
    const part = this.currentPart;
    this.movers.push({ part, body: this.movers.filter((m) => m.part === part).length, handle });
    return handle;
  }

  setBodyPose(body: BodyHandle, origin: Vec2, angle: number): void {
    const placed = must(this.machine.parts[this.currentPart], "placed part");
    this.b.setKinematicTarget(body, { x: placed.x + origin.x, y: placed.y + origin.y }, angle);
  }

  marble(id: number): MarbleState | null {
    const m = this.marbles.get(id);
    if (!m) return null;
    return this.marbleState(this.readAll(), m);
  }

  setMarbleVelocity(id: number, v: Vec2): void {
    const m = this.marbles.get(id);
    if (!m || this.toRemove.has(id)) return;
    this.b.setVelocity(m.body, v);
    this.stateFresh = false;
  }

  chainOf(marble: number): number {
    return this.marbles.get(marble)?.chain ?? this.newChain();
  }

  newChain(): number {
    return this.nextChain--;
  }

  trigger(cell: Vec2, chain: number): void {
    const { w, h } = this.machine.grid;
    if (cell.x < 0 || cell.y < 0 || cell.x >= w || cell.y >= h) return;
    const target = this.cells.get(cell.y * w + cell.x);
    if (!target?.instance.onTrigger) return;
    const caller = this.currentPart;
    this.currentPart = target.index;
    target.instance.onTrigger(this, chain);
    this.currentPart = caller;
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
    this.marbles.set(id, { id, body, value, chain: id });
    this.stateFresh = false;
    this.events.push({ type: "spawn", tick: this.tickNo, part: this.currentPart, marble: id });
    return id;
  }

  payout(id: number, binValue: number): void {
    const m = this.marbles.get(id);
    if (!m || this.toRemove.has(id)) return;
    this.credit(m.chain, binValue * m.value, id);
    this.toRemove.add(id);
  }

  score(id: number, value: number): void {
    const m = this.marbles.get(id);
    if (!m || this.toRemove.has(id)) return;
    this.credit(m.chain, value * m.value, id);
  }

  scoreChain(chain: number, value: number, marble = chain > 0 ? chain : 0): void {
    this.credit(chain, value, marble);
  }

  /** The payout rule: base x combo multiplier, where the combo continues within the window. */
  private credit(chainId: number, base: number, marble: number): void {
    const combo = SIM_CONFIG.combo;
    let chain = this.chains.get(chainId);
    if (!chain || this.tickNo - chain.last > combo.windowTicks) {
      chain = { last: this.tickNo, count: 0 };
      this.chains.set(chainId, chain);
    }
    chain.count++;
    chain.last = this.tickNo;
    const multiplier = comboMultiplier(chain.count, combo);
    const amount = base * multiplier;
    this.coins += amount;
    this.payouts++;
    this.maxCombo = Math.max(this.maxCombo, chain.count);
    this.events.push({ type: "payout", tick: this.tickNo, part: this.currentPart, marble, amount, combo: chain.count, multiplier });
  }

  private removeMarble(id: number): void {
    const m = this.marbles.get(id);
    if (!m) return;
    for (const c of this.b.colliders(m.body)) this.owners.delete(c);
    this.b.removeBody(m.body);
    this.live.splice(this.liveIndex(m.body), 1);
    this.marbles.delete(id);
    this.stateFresh = false;
  }

  /** All body states, read once per change (part behaviors may ask many times a tick). */
  private readAll(): Float64Array {
    if (this.stateFresh) return this.buffer;
    this.stateFresh = true;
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
    this.stateFresh = false;

    for (const e of b.drainContacts()) {
      const oa = this.owners.get(e.a);
      const ob = this.owners.get(e.b);
      if (!oa || !ob) continue;
      const [part, marble] = oa.kind === "part" ? [oa, ob] : [ob, oa];
      if (part.kind !== "part" || marble.kind !== "marble") continue;
      const loaded = this.byIndex[part.part];
      this.currentPart = part.part;
      if (e.started) loaded?.instance.onMarbleContact?.(this, part.shape, marble.id);
      else loaded?.instance.onMarbleContactEnd?.(this, part.shape, marble.id);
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

    // Forget combo chains that can no longer continue.
    if (this.tickNo % 600 === 0) {
      for (const [id, c] of this.chains) if (this.tickNo - c.last > SIM_CONFIG.combo.windowTicks) this.chains.delete(id);
    }

    this.tickNo++;
  }

  snapshot(): Snapshot {
    const state = this.readAll();
    const marbles: MarbleState[] = [];
    for (const m of this.marbles.values()) {
      marbles.push(this.marbleState(state, m));
    }
    const bodies: PartBodyState[] = this.movers.map((m) => {
      const o = this.liveIndex(m.handle) * BODY_STRIDE;
      return { part: m.part, body: m.body, x: state[o] ?? NaN, y: state[o + 1] ?? NaN, angle: state[o + 2] ?? NaN };
    });
    return { tick: this.tickNo, coins: this.coins, marbles, bodies };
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
    this.chains.clear();
    this.movers = [];
    this.byIndex = [];
    this.cells = new Map();
    this.stateFresh = false;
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
