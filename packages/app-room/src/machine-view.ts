// The machine in 3D: a GameView (the same interface the Pixi renderer uses), so
// the GameController drives it unchanged. Parts are extruded from the exact
// collider shapes core reports, then dressed up, so what you see is what the
// marbles hit. It only reads snapshots; nothing here touches the Sim.
import * as THREE from "three";
import { partBounds, partGeometry } from "@rube/core";
import type { Machine, PlacedPart, ShapeSpec, Snapshot, Tiers } from "@rube/core";
import type { GameView } from "@rube/ui";
import { CELL, FRAME, MARBLE_Z, PART_DEPTH, frameTop } from "./layout.js";
import type { GridSize } from "./layout.js";
import { COLORS, MAT } from "./materials.js";

const MAX_MARBLES = 2048;
const MARBLE_RADIUS = 0.2;
const POP_SECONDS = 0.18;

const MAIN_MATERIAL: Record<string, THREE.Material> = {
  ramp: MAT.brass,
  funnel: MAT.brass,
  splitter: MAT.brass,
  bin: MAT.copper,
  bumper: MAT.copper,
  domino: MAT.walnut,
  seesaw: MAT.copper,
};
const MOVING_MATERIAL: Record<string, THREE.Material> = { domino: MAT.parchment, seesaw: MAT.brass };

interface PartView {
  key: string;
  group: THREE.Group;
  moving: THREE.Group[];
  rest: { x: number; y: number; angle: number }[];
  /** Seconds left of the "just placed" pop. */
  pop: number;
  /** 1 right after a payout, fading to 0. */
  flash: number;
  glow: THREE.MeshStandardMaterial | null;
}

/** A collider as a mesh `depth` cells thick, standing on the board. +y is flipped to up. */
function solid(spec: ShapeSpec, depth: number, material: THREE.Material): THREE.Mesh {
  const ox = spec.offset?.x ?? 0;
  const oy = spec.offset?.y ?? 0;
  const s = spec.shape;
  let mesh: THREE.Mesh;
  if (s.kind === "box") {
    mesh = new THREE.Mesh(new THREE.BoxGeometry(s.halfW * 2, s.halfH * 2, depth), material);
    mesh.position.set(ox, -oy, depth / 2);
  } else if (s.kind === "circle") {
    const g = new THREE.CylinderGeometry(s.radius, s.radius, depth, 28);
    g.rotateX(Math.PI / 2);
    mesh = new THREE.Mesh(g, material);
    mesh.position.set(ox, -oy, depth / 2);
  } else {
    const shape = new THREE.Shape(s.points.map((p) => new THREE.Vector2(p.x + ox, -(p.y + oy))));
    mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), material);
  }
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function add(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, -y, z);
  m.castShadow = material !== MAT.glass;
  group.add(m);
  return m;
}

/** Non-physical trim, in footprint-local cells. Returns the material that glows on a payout. */
function dress(group: THREE.Group, p: PlacedPart, tier: number, material: THREE.Material | null): THREE.MeshStandardMaterial | null {
  const own = (m: THREE.MeshStandardMaterial) => {
    const c = m.clone();
    c.emissive.set(COLORS.gold);
    c.emissiveIntensity = 0;
    return material ?? c;
  };
  const m = (x: THREE.Material) => material ?? x;
  let glow: THREE.MeshStandardMaterial | null = null;
  const lit = (x: THREE.MeshStandardMaterial) => {
    const o = own(x);
    if (!material) glow = o as THREE.MeshStandardMaterial;
    return o;
  };
  const axial = (r0: number, r1: number, d: number) => new THREE.CylinderGeometry(r0, r1, d, 28).rotateX(Math.PI / 2);
  switch (p.part) {
    case "source": {
      // A brass drum on a bracket above, with the mouth where marbles appear.
      add(group, new THREE.CylinderGeometry(0.46, 0.3, 0.34, 28), m(MAT.brass), 0.5, 0.17, MARBLE_Z);
      add(group, new THREE.TorusGeometry(0.46, 0.05, 10, 28).rotateX(Math.PI / 2), m(MAT.copper), 0.5, 0.02, MARBLE_Z);
      add(group, new THREE.CylinderGeometry(0.27, 0.27, 0.34, 28, 1, true), m(MAT.copper), 0.5, 0.48, MARBLE_Z);
      break;
    }
    case "bumper": {
      add(group, axial(0.17, 0.2, 0.12), lit(MAT.gold), 0.5, 0.5, PART_DEPTH + 0.05);
      add(group, new THREE.TorusGeometry(0.3, 0.045, 10, 32), m(MAT.brass), 0.5, 0.5, PART_DEPTH);
      break;
    }
    case "bin": {
      if (p.rot === 0) {
        add(group, new THREE.BoxGeometry(0.84, 0.78, 0.03), m(MAT.glass), 0.5, 0.51, PART_DEPTH);
        add(group, new THREE.BoxGeometry(0.84, 0.16, 0.5), lit(MAT.gold), 0.5, 0.82, MARBLE_Z);
        add(group, new THREE.BoxGeometry(0.96, 0.07, 0.07), m(MAT.brass), 0.5, 0.12, PART_DEPTH);
      }
      break;
    }
    case "splitter": {
      add(group, new THREE.ConeGeometry(0.12, 0.3, 4), m(MAT.verdigris), 0.5, 0.65, 0.08);
      break;
    }
    case "domino":
    case "seesaw":
    case "ramp":
    case "funnel":
      break;
  }
  // Tier pips: one gold stud per tier above the first.
  const { w, h } = partBounds({ ...p, x: 0, y: 0 });
  for (let i = 1; i < tier; i++) add(group, axial(0.05, 0.05, 0.06), m(MAT.gold), w / 2 + (i - tier / 2) * 0.16, h - 0.06, PART_DEPTH + 0.02);
  return glow;
}

function buildPart(p: PlacedPart, tier: 1 | 2 | 3, override: THREE.Material | null = null): Omit<PartView, "key" | "pop" | "flash"> {
  const group = new THREE.Group();
  const geo = partGeometry(p, tier);
  for (const s of geo.statics) if (!s.sensor) group.add(solid(s, PART_DEPTH, override ?? MAIN_MATERIAL[p.part] ?? MAT.brass));
  const moving = geo.moving.map((body) => {
    const g = new THREE.Group();
    for (const s of body.shapes) if (!s.sensor) g.add(solid(s, PART_DEPTH * 0.92, override ?? MOVING_MATERIAL[p.part] ?? MAT.brass));
    group.add(g);
    return g;
  });
  const rest = geo.moving.map((b) => ({ x: b.origin.x, y: b.origin.y, angle: b.angle }));
  const glow = dress(group, p, tier, override);
  return { group, moving, rest, glow };
}

function dispose(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose();
  });
}

/** What the room does when the machine does something (sparks, coins, sounds). */
export interface MachineHooks {
  payout?(at: THREE.Vector3, amount: number, combo: number): void;
  changed?(kind: "placed" | "removed"): void;
  resized?(grid: GridSize): void;
  cleared?(): void;
}

export class MachineView implements GameView {
  /** Holds everything on the board; local units are cells with +y up. */
  readonly root = new THREE.Group();
  readonly marbles: THREE.InstancedMesh;
  private readonly partsRoot = new THREE.Group();
  private readonly guides = new THREE.Group();
  private parts: PartView[] = [];
  private machine: Machine | null = null;
  private tiers: Tiers = {};
  private grid: GridSize = { w: 0, h: 0 };
  private ghost: THREE.Group | null = null;
  private ghostKey = "";
  private readonly dropLine: THREE.Mesh;
  private readonly outline: THREE.LineSegments;
  private highlighted = -1;
  private hidden = -1;
  private prev: Snapshot | null = null;
  private curr: Snapshot | null = null;
  private readonly scratch = new THREE.Matrix4();

  constructor(private readonly hooks: MachineHooks = {}) {
    this.root.scale.setScalar(CELL);
    this.marbles = new THREE.InstancedMesh(new THREE.SphereGeometry(MARBLE_RADIUS, 20, 14), MAT.steel, MAX_MARBLES);
    this.marbles.count = 0;
    this.marbles.castShadow = true;
    this.marbles.frustumCulled = false;
    this.dropLine = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1, 0.04), new THREE.MeshBasicMaterial({ color: COLORS.gold, transparent: true, opacity: 0.35, depthWrite: false }));
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: COLORS.gold }));
    this.outline.visible = false;
    this.dropLine.visible = false;
    this.root.add(this.partsRoot, this.guides, this.marbles, this.outline);
    this.guides.add(this.dropLine);
  }

  get size(): GridSize {
    return this.grid;
  }

  get partCount(): number {
    return this.parts.length;
  }

  /** Room position of a grid point. */
  toRoom(x: number, y: number, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(FRAME.left + x * CELL, frameTop(this.grid) - y * CELL, FRAME.z + MARBLE_Z * CELL);
  }

  setTiers(tiers: Tiers): void {
    this.tiers = tiers;
  }

  setMachine(machine: Machine): void {
    const first = this.machine === null;
    if (machine.grid.w !== this.grid.w || machine.grid.h !== this.grid.h) {
      this.grid = { ...machine.grid };
      this.root.position.set(FRAME.left, frameTop(this.grid), FRAME.z);
      this.hooks.resized?.(this.grid);
    }
    const pool = new Map(this.parts.map((v) => [v.key, v] as const));
    let placed = false;
    this.parts = machine.parts.map((p) => {
      const tier = this.tiers[p.part] ?? 1;
      const key = JSON.stringify([p, tier]);
      const old = pool.get(key);
      if (old) {
        pool.delete(key);
        return old;
      }
      const view = { ...buildPart(p, tier), key, pop: first ? 0 : POP_SECONDS, flash: 0 };
      this.partsRoot.add(view.group);
      placed = true;
      return view;
    });
    for (const v of pool.values()) {
      this.partsRoot.remove(v.group);
      dispose(v.group);
      v.glow?.dispose();
    }
    this.machine = machine;
    this.restPoses();
    this.layoutParts();
    this.updateDropLine();
    if (!first && placed) this.hooks.changed?.("placed");
    else if (!first && pool.size > 0) this.hooks.changed?.("removed");
  }

  setGhost(ghost: { part: PlacedPart; valid: boolean } | null): void {
    const key = ghost ? JSON.stringify([{ ...ghost.part, x: 0, y: 0 }, ghost.valid]) : "";
    if (key !== this.ghostKey) {
      if (this.ghost) {
        this.root.remove(this.ghost);
        dispose(this.ghost);
      }
      this.ghost = null;
      this.ghostKey = key;
      if (ghost) {
        const g = buildPart({ ...ghost.part, x: 0, y: 0 }, 1, ghost.valid ? MAT.ghostOk : MAT.ghostBad);
        g.moving.forEach((m, i) => pose(m, g.rest[i]));
        g.group.traverse((o) => (o.castShadow = false));
        this.ghost = g.group;
        this.root.add(g.group);
      }
    }
    if (ghost && this.ghost) this.ghost.position.set(ghost.part.x, -ghost.part.y, 0.03);
  }

  setHighlight(index: number): void {
    this.highlighted = index;
    const p = this.machine?.parts[index];
    this.outline.visible = p !== undefined;
    if (!p) return;
    const r = partBounds(p);
    this.outline.scale.set(r.w, r.h, PART_DEPTH + 0.1);
    this.outline.position.set(r.x + r.w / 2, -(r.y + r.h / 2), (PART_DEPTH + 0.1) / 2);
  }

  setHidden(index: number): void {
    this.hidden = index;
    this.parts.forEach((v, i) => (v.group.visible = i !== index));
    this.outline.visible = this.highlighted >= 0 && index < 0;
  }

  setGuides(on: boolean): void {
    this.guides.visible = on;
  }

  setSnapshots(prev: Snapshot | null, curr: Snapshot | null): void {
    this.prev = prev;
    this.curr = curr;
    if (!curr) this.restPoses();
  }

  payout(partIndex: number, amount: number, combo: number): void {
    const p = this.machine?.parts[partIndex];
    const v = this.parts[partIndex];
    if (!p || !v) return;
    v.flash = 1;
    const r = partBounds(p);
    this.hooks.payout?.(this.toRoom(r.x + r.w / 2, r.y + r.h / 2), amount, combo);
  }

  clearPopups(): void {
    for (const v of this.parts) v.flash = 0;
    this.hooks.cleared?.();
  }

  render(alpha: number, _animDt: number, dt: number): void {
    for (const v of this.parts) {
      if (v.pop > 0) v.pop = Math.max(0, v.pop - dt);
      if (v.flash > 0) v.flash = Math.max(0, v.flash - dt * 4);
      if (v.glow) v.glow.emissiveIntensity = v.flash * 2.5;
    }
    this.layoutParts();
    this.poseBodies(alpha);
    this.poseMarbles(alpha);
  }

  /** A marble to ride: `id` if it is still running, otherwise the newest one. Position and velocity in metres. */
  marble(id: number): { id: number; at: THREE.Vector3; vel: THREE.Vector3 } | null {
    const list = this.curr?.marbles;
    const m = list?.find((c) => c.id === id) ?? list?.at(-1);
    if (!m) return null;
    return { id: m.id, at: this.toRoom(m.x, m.y), vel: new THREE.Vector3(m.vx * CELL, -m.vy * CELL, 0) };
  }

  private layoutParts(): void {
    this.parts.forEach((v, i) => {
      const p = this.machine?.parts[i];
      if (!p) return;
      const t = v.pop / POP_SECONDS;
      // A just-placed part drives in from in front of the board and lands.
      v.group.position.set(p.x, -p.y, t * t * 0.9);
    });
  }

  private restPoses(): void {
    for (const v of this.parts) v.moving.forEach((g, i) => pose(g, v.rest[i]));
  }

  private poseBodies(alpha: number): void {
    const curr = this.curr;
    if (!curr) return;
    curr.bodies.forEach((b, i) => {
      const v = this.parts[b.part];
      const p = this.machine?.parts[b.part];
      const g = v?.moving[b.body];
      if (!g || !p) return;
      const a = this.prev?.bodies[i] ?? b;
      pose(g, { x: a.x + (b.x - a.x) * alpha - p.x, y: a.y + (b.y - a.y) * alpha - p.y, angle: a.angle + (b.angle - a.angle) * alpha });
    });
  }

  private poseMarbles(alpha: number): void {
    const list = this.curr?.marbles ?? [];
    const before = this.prev?.marbles ?? [];
    let j = 0;
    let n = 0;
    for (const c of list) {
      if (n >= MAX_MARBLES) break;
      while (j < before.length && (before[j]?.id ?? Infinity) < c.id) j++; // both lists ascend by id
      const p = before[j]?.id === c.id ? before[j] : c;
      const x = (p?.x ?? c.x) + (c.x - (p?.x ?? c.x)) * alpha;
      const y = (p?.y ?? c.y) + (c.y - (p?.y ?? c.y)) * alpha;
      this.marbles.setMatrixAt(n++, this.scratch.makeTranslation(x, -y, MARBLE_Z));
    }
    this.marbles.count = n;
    this.marbles.instanceMatrix.needsUpdate = true;
  }

  /** In build mode, shows where the Source's marbles fall before they meet a part. */
  private updateDropLine(): void {
    const m = this.machine;
    const source = m?.parts.find((p) => p.part === "source");
    this.dropLine.visible = source !== undefined;
    if (!m || !source) return;
    const x = source.x + 0.5;
    let end = m.grid.h;
    for (const p of m.parts) {
      if (p === source) continue;
      const r = partBounds(p);
      if (x > r.x && x < r.x + r.w && r.y > source.y) end = Math.min(end, r.y);
    }
    const start = source.y + 0.7;
    const len = Math.max(0.01, end - start);
    this.dropLine.scale.y = len;
    this.dropLine.position.set(x, -(start + len / 2), MARBLE_Z);
  }

  /** For tests: whether part `index` is drawn. */
  isVisible(index: number): boolean {
    return index !== this.hidden && this.parts[index]?.group.visible === true;
  }
}

function pose(g: THREE.Group, at: { x: number; y: number; angle: number } | undefined): void {
  if (!at) return;
  g.position.set(at.x, -at.y, 0);
  g.rotation.z = -at.angle;
}
