// The player's stand-in body: an inventor in a top hat and goggles, built from
// simple shapes and animated in code until there is a real model.
import * as THREE from "three";
import { COLORS, MAT } from "./materials.js";

const cloth = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 });

function mesh(g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  parent.add(o);
  return o;
}

export class Inventor {
  /** Origin at the feet, facing -z. */
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly legs: [THREE.Group, THREE.Group];
  private readonly arms: [THREE.Group, THREE.Group];
  private readonly head = new THREE.Group();
  private phase = 0;
  private stride = 0;
  private raise = 0;
  /** Seconds left of the hammering swing after placing a part. */
  private swing = 0;

  constructor() {
    const coat = cloth(0x5a3b2a);
    const trousers = cloth(0x34302c);
    const waistcoat = cloth(COLORS.verdigris);
    const skin = cloth(0xc58f6a);
    const boots = cloth(0x1f1a17);

    mesh(new THREE.CapsuleGeometry(0.2, 0.36, 6, 16), coat, 0, 1.1, 0, this.body);
    mesh(new THREE.CylinderGeometry(0.21, 0.29, 0.34, 18, 1, true), coat, 0, 0.8, 0.01, this.body).material = Object.assign(coat.clone(), { side: THREE.DoubleSide });
    mesh(new THREE.BoxGeometry(0.2, 0.4, 0.06), waistcoat, 0, 1.12, -0.18, this.body);
    mesh(new THREE.TorusGeometry(0.21, 0.025, 8, 24).rotateX(Math.PI / 2), MAT.brass, 0, 0.93, 0, this.body);
    // A brass boiler backpack, since the player mostly sees their own back.
    mesh(new THREE.CapsuleGeometry(0.11, 0.2, 6, 14), MAT.brass, 0, 1.16, 0.26, this.body);
    mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8), MAT.copper, 0.09, 1.38, 0.28, this.body);
    mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 16).rotateX(Math.PI / 2), MAT.parchment, 0, 1.2, 0.375, this.body);

    this.head.position.y = 1.5;
    mesh(new THREE.SphereGeometry(0.145, 20, 16), skin, 0, 0.05, 0, this.head);
    mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.025, 24), boots, 0, 0.14, 0, this.head);
    mesh(new THREE.CylinderGeometry(0.15, 0.14, 0.22, 24), boots, 0, 0.25, 0, this.head);
    mesh(new THREE.CylinderGeometry(0.153, 0.148, 0.045, 24), MAT.copper, 0, 0.175, 0, this.head);
    for (const x of [-0.06, 0.06]) mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 18), MAT.brass, x, 0.07, -0.135, this.head);
    this.body.add(this.head);

    const limb = (x: number, y: number, len: number, r: number, m: THREE.Material, end: THREE.Material, foot: boolean): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(x, y, 0);
      mesh(new THREE.CapsuleGeometry(r, len - r * 2, 4, 12), m, 0, -len / 2, 0, g);
      if (foot) mesh(new THREE.BoxGeometry(0.13, 0.1, 0.26), end, 0, -len + 0.05, -0.04, g);
      else mesh(new THREE.SphereGeometry(0.065, 12, 10), end, 0, -len, 0, g);
      return g;
    };
    this.legs = [limb(-0.11, 0.8, 0.8, 0.085, trousers, boots, true), limb(0.11, 0.8, 0.8, 0.085, trousers, boots, true)];
    this.arms = [limb(-0.27, 1.36, 0.56, 0.065, coat, skin, false), limb(0.27, 1.36, 0.56, 0.065, coat, skin, false)];
    // The right hand carries a spanner.
    const spanner = new THREE.Group();
    mesh(new THREE.BoxGeometry(0.035, 0.035, 0.3), MAT.steel, 0, 0, -0.14, spanner);
    mesh(new THREE.TorusGeometry(0.045, 0.018, 8, 14, Math.PI * 1.5).rotateX(Math.PI / 2), MAT.steel, 0, 0, -0.32, spanner);
    spanner.position.y = -0.58;
    this.arms[1].add(spanner);
    this.body.add(...this.arms);
    this.root.add(this.body, ...this.legs);
  }

  hammer(): void {
    this.swing = 0.28;
  }

  /** Returns true on frames where a foot lands (for footstep sounds). */
  update(dt: number, s: { speed: number; onGround: boolean; aiming: boolean; pitch: number }): boolean {
    const before = Math.floor(this.phase / Math.PI);
    if (s.onGround) this.phase += s.speed * dt * 2.3;
    const ease = 1 - Math.exp(-dt * 12);
    this.stride += (Math.min(1, s.speed / 4.5) - this.stride) * ease;
    this.raise += ((s.aiming ? 1 : 0) - this.raise) * ease;
    this.swing = Math.max(0, this.swing - dt);
    const a = Math.sin(this.phase) * this.stride * 0.75;
    const air = s.onGround ? 0 : 0.5;
    this.legs[0].rotation.x = a + air;
    this.legs[1].rotation.x = -a - air * 0.4;
    this.arms[0].rotation.x = -a * 0.9;
    const knock = Math.sin((this.swing / 0.28) * Math.PI) * 0.9;
    this.arms[1].rotation.x = a * 0.9 * (1 - this.raise) + this.raise * (1.25 + s.pitch) + knock;
    this.arms[0].rotation.z = -0.12;
    this.arms[1].rotation.z = 0.12 * (1 - this.raise);
    this.body.position.y = Math.abs(Math.cos(this.phase)) * 0.035 * this.stride;
    this.body.rotation.x = -this.stride * 0.07;
    this.head.rotation.x = s.pitch * 0.6;
    return s.onGround && s.speed > 0.8 && Math.floor(this.phase / Math.PI) !== before;
  }
}
