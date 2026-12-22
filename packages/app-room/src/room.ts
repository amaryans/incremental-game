// The workshop around the machine: walls, frame, catwalk, stairs, lever,
// workbench, hopper and a stand-in Grand Contraption. Built from layout.ts.
import * as THREE from "three";
import { BENCH, CATWALK, CELL, CONTRAPTION, FRAME, HOPPER, LEVER, ROOM, catwalkPosts, frameTop, railBoxes, stairBoxes } from "./layout.js";
import type { Box, GridSize } from "./layout.js";
import { COLORS, MAT, brick, planks } from "./materials.js";

function block(b: Box, material: THREE.Material | THREE.Material[]): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0), material);
  m.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
  m.castShadow = m.receiveShadow = true;
  return m;
}

function rod(from: THREE.Vector3, to: THREE.Vector3, r: number, material: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, from.distanceTo(to), 10), material);
  m.position.copy(from).lerp(to, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  m.castShadow = true;
  return m;
}

/** A toothed wheel facing +z. */
function gear(radius: number, teeth: number, thick: number, material: THREE.Material): THREE.Mesh {
  const s = new THREE.Shape();
  const n = teeth * 4;
  for (let i = 0; i <= n; i++) {
    const r = i % 4 < 2 ? radius : radius * 0.88;
    const a = (i / n) * Math.PI * 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const h = new THREE.Path();
    h.absarc(Math.cos(a) * radius * 0.5, Math.sin(a) * radius * 0.5, radius * 0.19, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 8 }), material);
  m.castShadow = m.receiveShadow = true;
  return m;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class Room {
  readonly root = new THREE.Group();
  private readonly frame = new THREE.Group();
  private readonly lever = new THREE.Group();
  private readonly gears: { mesh: THREE.Mesh; rate: number }[] = [];
  private readonly gauge: THREE.Mesh;
  private readonly signal: THREE.MeshStandardMaterial;
  private leverAt = 0;
  private spin = 0;

  constructor() {
    this.walls();
    this.lights();
    this.catwalk();
    this.root.add(this.frame);

    // Lever: a pedestal, a swinging arm and a signal lamp.
    this.root.add(block({ x0: LEVER.x - 0.2, x1: LEVER.x + 0.2, y0: 0, y1: 0.75, z0: LEVER.z - 0.2, z1: LEVER.z + 0.2 }, MAT.iron));
    this.lever.position.set(LEVER.x, 0.75, LEVER.z);
    this.lever.add(rod(V(0, 0, 0), V(0, 0.75, 0), 0.035, MAT.brass));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 18, 14), MAT.red);
    knob.position.y = 0.78;
    knob.castShadow = true;
    this.lever.add(knob);
    this.root.add(this.lever);
    this.signal = new THREE.MeshStandardMaterial({ color: 0x334a3a, emissive: 0x58e08a, emissiveIntensity: 0 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), this.signal);
    lamp.position.set(LEVER.x, 2.1, 0.12);
    this.root.add(lamp, rod(V(LEVER.x, 0, -0.1), V(LEVER.x, 2.05, 0.1), 0.03, MAT.copper));

    // Workbench: walnut top, iron legs, tools and a spare gear.
    const b = BENCH;
    this.root.add(block({ ...b, y0: b.y1 - 0.1 }, MAT.walnut));
    for (const x of [b.x0 + 0.08, b.x1 - 0.08]) for (const z of [b.z0 + 0.1, b.z1 - 0.1]) this.root.add(block({ x0: x - 0.05, x1: x + 0.05, y0: 0, y1: b.y1 - 0.1, z0: z - 0.05, z1: z + 0.05 }, MAT.iron));
    this.root.add(block({ x0: b.x0, x1: b.x0 + 0.06, y0: b.y1, y1: 2.3, z0: b.z0, z1: b.z1 }, MAT.walnut));
    this.root.add(block({ x0: b.x0 + 0.06, x1: b.x0 + 0.08, y0: 1.2, y1: 2.1, z0: b.z0 + 0.3, z1: b.z0 + 1.5 }, MAT.parchment));
    const spare = gear(0.28, 14, 0.07, MAT.brass);
    spare.rotation.x = -Math.PI / 2;
    spare.position.set(b.x0 + 0.55, b.y1 + 0.01, b.z1 - 0.5);
    this.root.add(spare, rod(V(b.x1 - 0.3, b.y1 + 0.03, b.z0 + 0.4), V(b.x1 - 0.5, b.y1 + 0.03, b.z0 + 1.1), 0.025, MAT.steel));

    // Hopper: feeds the Grand Contraption.
    const h = HOPPER;
    this.root.add(block({ ...h, y1: 0.6 }, MAT.copper));
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.36, 0.5, 4, 1, true), new THREE.MeshStandardMaterial({ color: COLORS.brass, metalness: 0.8, roughness: 0.35, side: THREE.DoubleSide }));
    cone.rotation.y = Math.PI / 4;
    cone.position.set((h.x0 + h.x1) / 2, 0.85, (h.z0 + h.z1) / 2);
    cone.castShadow = true;
    this.root.add(cone, rod(V(h.x1 - 0.1, 0.35, 3), V(CONTRAPTION.x0 + 0.3, 0.35, 3), 0.16, MAT.copper));

    // Grand Contraption stand-in: gears that turn faster as coins are delivered.
    const c = CONTRAPTION;
    this.root.add(block({ ...c, x0: c.x0 + 0.6 }, MAT.iron));
    const wheels: [number, number, number, number, THREE.Material][] = [
      [1.5, 28, 3.9, 3.2, MAT.brass],
      [0.8, 15, 2.02, 1.94, MAT.copper],
      [0.62, 12, 2.0, 4.42, MAT.verdigris],
      [0.7, 13, 5.1, 4.98, MAT.copper],
    ];
    for (const [r, teeth, y, z, m] of wheels) {
      const g = gear(r, teeth, 0.22, m);
      const hub = new THREE.Group();
      hub.position.set(c.x0 + 0.58, y, z);
      hub.rotation.y = -Math.PI / 2;
      hub.add(g);
      this.root.add(hub);
      this.gears.push({ mesh: g, rate: (r === 1.5 ? 1 : -1) * (1.5 / r) });
    }
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 3.2, 20), MAT.glass);
    tube.position.set(c.x0 + 0.3, 2.2, c.z0 + 0.4);
    this.gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1, 18), new THREE.MeshStandardMaterial({ color: COLORS.gold, emissive: COLORS.gold, emissiveIntensity: 0.5 }));
    this.gauge.position.copy(tube.position);
    this.root.add(this.gauge, tube);
    this.setDelivered(0);
  }

  private walls(): void {
    const r = ROOM;
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const plane = (pw: number, ph: number, m: THREE.Material, at: THREE.Vector3, rx: number, ry: number) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), m);
      p.position.copy(at);
      p.rotation.set(rx, ry, 0);
      p.receiveShadow = true;
      this.root.add(p);
    };
    plane(w, d, planks(5, 3.5), V(0, 0, (r.z0 + r.z1) / 2), -Math.PI / 2, 0);
    plane(w, d, planks(5, 3, [52, 40, 32]), V(0, r.y1, (r.z0 + r.z1) / 2), Math.PI / 2, 0);
    plane(w, r.y1, brick(9, 4), V(0, r.y1 / 2, r.z0), 0, 0);
    plane(w, r.y1, brick(9, 4), V(0, r.y1 / 2, r.z1), 0, Math.PI);
    plane(d, r.y1, brick(6, 4), V(r.x0, r.y1 / 2, (r.z0 + r.z1) / 2), 0, Math.PI / 2);
    plane(d, r.y1, brick(6, 4), V(r.x1, r.y1 / 2, (r.z0 + r.z1) / 2), 0, -Math.PI / 2);
    // Roof beams and steam pipes.
    for (const z of [2.2, 5.6, 9.6]) this.root.add(block({ x0: r.x0, x1: r.x1, y0: 7.5, y1: 7.85, z0: z - 0.14, z1: z + 0.14 }, MAT.walnut));
    this.root.add(rod(V(r.x0, 7, -0.35), V(r.x1, 7, -0.35), 0.12, MAT.copper), rod(V(r.x0 + 0.25, 0, 0), V(r.x0 + 0.25, 7.5, 0), 0.1, MAT.copper), rod(V(r.x0 + 0.25, 6.2, 0), V(r.x0 + 0.25, 6.2, 11), 0.07, MAT.brass));
  }

  private lights(): void {
    this.root.add(new THREE.HemisphereLight(0xffe2bd, 0x3a2c22, 0.75));
    const key = new THREE.DirectionalLight(0xffdfb0, 2.1);
    key.position.set(-5, 11, 10);
    key.target.position.set(-1, 2, 2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 1, far: 26 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    this.root.add(key, key.target);
    for (const [x, z] of [[-7, 3.6], [-1.5, 4], [4.4, 4]] as const) {
      const light = new THREE.PointLight(0xffb866, 16, 12, 1.8);
      light.position.set(x, 5.9, z);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), MAT.lamp);
      bulb.position.set(x, 6, z);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.3, 24, 1, true), new THREE.MeshStandardMaterial({ color: COLORS.verdigris, side: THREE.DoubleSide, roughness: 0.5 }));
      shade.position.set(x, 6.2, z);
      this.root.add(light, bulb, shade, rod(V(x, 6.3, z), V(x, 8, z), 0.015, MAT.iron));
    }
  }

  private catwalk(): void {
    const c = CATWALK;
    const deck = planks(4, 0.5, [92, 66, 46]);
    this.root.add(block({ x0: c.x0, x1: c.x1, y0: c.y - c.thick, y1: c.y, z0: c.z0, z1: c.z1 }, deck));
    for (const p of catwalkPosts()) this.root.add(block(p, MAT.iron));
    for (const s of stairBoxes()) this.root.add(block({ ...s, y0: s.y1 - 0.07 }, MAT.walnut));
    const bottom = V(c.x1 + 3.6, 0.05, 0);
    for (const z of [c.z0 + 0.05, c.z1 - 0.05]) this.root.add(rod(V(c.x1, c.y - 0.1, z), V(bottom.x, bottom.y, z), 0.06, MAT.iron));
    for (const r of railBoxes()) {
      const alongX = r.x1 - r.x0 > 0.1;
      const mid = (a: number, b: number) => (a + b) / 2;
      const at = (t: number, y: number) => (alongX ? V(r.x0 + (r.x1 - r.x0) * t, y, mid(r.z0, r.z1)) : V(mid(r.x0, r.x1), y, r.z0 + (r.z1 - r.z0) * t));
      this.root.add(rod(at(0, r.y1), at(1, r.y1), 0.035, MAT.brass), rod(at(0, r.y0 + 0.5), at(1, r.y0 + 0.5), 0.02, MAT.brass));
      const n = alongX ? 8 : 1;
      for (let i = 0; i <= n; i++) this.root.add(rod(at(i / n, r.y0), at(i / n, r.y1), 0.03, MAT.iron));
    }
  }

  /** Rebuilds the machine frame when the Bench grows. */
  setGrid(grid: GridSize): void {
    this.frame.clear();
    const x0 = FRAME.left;
    const x1 = x0 + grid.w * CELL;
    const y0 = FRAME.bottom;
    const y1 = frameTop(grid);
    const board = block({ x0, x1, y0, y1, z0: -0.1, z1: -0.005 }, new THREE.MeshStandardMaterial({ color: 0x2c2825, roughness: 0.95 }));
    this.frame.add(board);
    const t = 0.2;
    const f = 0.22;
    this.frame.add(
      block({ x0: x0 - t, x1: x1 + t, y0: y1, y1: y1 + t, z0: -0.2, z1: f }, MAT.brass),
      block({ x0: x0 - t, x1: x1 + t, y0: y0 - t, y1: y0, z0: -0.2, z1: f }, MAT.brass),
      block({ x0: x0 - t, x1: x0, y0, y1, z0: -0.2, z1: f }, MAT.brass),
      block({ x0: x1, x1: x1 + t, y0, y1, z0: -0.2, z1: f }, MAT.brass),
      // Coin trough and feet.
      block({ x0: x0 - t, x1: x1 + t, y0: 0, y1: 0.16, z0: -0.2, z1: 0.85 }, MAT.walnut),
    );
    const studs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 10, 8), MAT.copper, (grid.w + grid.h + 2) * 2);
    const m = new THREE.Matrix4();
    let n = 0;
    for (let i = 0; i <= grid.w; i++) for (const y of [y0 - t / 2, y1 + t / 2]) studs.setMatrixAt(n++, m.makeTranslation(x0 + i * CELL, y, f));
    for (let i = 0; i <= grid.h; i++) for (const x of [x0 - t / 2, x1 + t / 2]) studs.setMatrixAt(n++, m.makeTranslation(x, y0 + i * CELL, f));
    this.frame.add(studs);
    // Grid lines, so a cell is easy to aim at from across the room.
    const pts: number[] = [];
    for (let i = 1; i < grid.w; i++) pts.push(x0 + i * CELL, y0, 0.002, x0 + i * CELL, y1, 0.002);
    for (let i = 1; i < grid.h; i++) pts.push(x0, y0 + i * CELL, 0.002, x1, y0 + i * CELL, 0.002);
    const lines = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    this.frame.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: COLORS.brass, transparent: true, opacity: 0.4 })));
  }

  /** 0..1 of the delivery goal. */
  setDelivered(share: number): void {
    const s = Math.min(1, Math.max(0.01, share));
    this.gauge.scale.y = s * 3.1;
    this.gauge.position.y = 0.65 + (s * 3.1) / 2;
    this.spin = share > 0 ? 0.12 + share * 1.2 : 0;
  }

  update(dt: number, running: boolean): void {
    this.leverAt += ((running ? 1 : 0) - this.leverAt) * (1 - Math.exp(-dt * 14));
    this.lever.rotation.x = -0.55 + this.leverAt * 1.1;
    this.signal.emissiveIntensity = this.leverAt * 2.5;
    for (const g of this.gears) g.mesh.rotation.z += g.rate * this.spin * dt;
  }
}
