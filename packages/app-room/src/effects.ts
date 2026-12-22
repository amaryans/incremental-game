// Render-only juice: coins that spill out of the machine into the trough, and
// floating payout numbers.
import * as THREE from "three";
import { MAT } from "./materials.js";

const MAX_COINS = 500;
const MAX_LABELS = 48;

interface Coin {
  p: THREE.Vector3;
  v: THREE.Vector3;
  spin: number;
  age: number;
}

export class Effects {
  readonly root = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private coins: Coin[] = [];
  private labels: { sprite: THREE.Sprite; age: number; size: number }[] = [];
  private readonly textures = new Map<string, THREE.Texture>();
  private readonly dummy = new THREE.Object3D();

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.055, 0.014, 14), MAT.gold, MAX_COINS);
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.root.add(this.mesh);
  }

  payout(at: THREE.Vector3, amount: number, combo: number): void {
    const n = Math.min(10, Math.max(1, Math.ceil(amount)));
    for (let i = 0; i < n; i++) {
      this.coins.push({
        p: at.clone().add(new THREE.Vector3(0, 0, 0.25)),
        v: new THREE.Vector3((Math.random() - 0.5) * 1.6, 1.4 + Math.random() * 1.4, 0.35 + Math.random() * 0.7),
        spin: Math.random() * 10,
        age: 0,
      });
    }
    if (this.coins.length > MAX_COINS) this.coins.splice(0, this.coins.length - MAX_COINS);
    this.label(at, amount, combo);
  }

  private label(at: THREE.Vector3, amount: number, combo: number): void {
    const text = `+${Number(amount.toFixed(2))}${combo > 1 ? `  ×${combo}` : ""}`;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture(text), transparent: true, depthWrite: false }));
    sprite.position.copy(at).add(new THREE.Vector3(0, 0.2, 0.4));
    this.labels.push({ sprite, age: 0, size: 0.34 + Math.min(10, combo - 1) * 0.045 });
    this.root.add(sprite);
    if (this.labels.length > MAX_LABELS) this.drop(this.labels.shift());
  }

  private texture(text: string): THREE.Texture {
    const known = this.textures.get(text);
    if (known) return known;
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const g = c.getContext("2d");
    if (g) {
      g.font = "bold 44px Georgia, serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 9;
      g.strokeStyle = "#2b2622";
      g.strokeText(text, 128, 33);
      g.fillStyle = "#f2c14e";
      g.fillText(text, 128, 33);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.textures.set(text, t);
    return t;
  }

  private drop(l: { sprite: THREE.Sprite } | undefined): void {
    if (!l) return;
    this.root.remove(l.sprite);
    l.sprite.material.dispose();
  }

  clear(): void {
    for (const l of this.labels) this.drop(l);
    this.labels = [];
  }

  update(dt: number): void {
    const floor = 0.19; // top of the trough
    for (const c of this.coins) {
      c.age += dt;
      c.v.y -= 9.8 * dt;
      c.p.addScaledVector(c.v, dt);
      if (c.p.y < floor) {
        c.p.y = floor;
        c.v.set(c.v.x * 0.5, Math.abs(c.v.y) > 1 ? -c.v.y * 0.35 : 0, c.v.z * 0.4);
        if (c.v.y === 0) c.spin = 0;
      }
      if (c.p.z > 0.78) c.v.z = -Math.abs(c.v.z) * 0.3;
    }
    this.coins = this.coins.filter((c) => c.age < 4);
    this.coins.forEach((c, i) => {
      this.dummy.position.copy(c.p);
      this.dummy.rotation.set(c.spin === 0 ? 0 : c.age * c.spin, 0, c.spin === 0 ? 0 : c.age * 3);
      this.dummy.scale.setScalar(Math.min(1, (4 - c.age) * 2));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.count = this.coins.length;
    this.mesh.instanceMatrix.needsUpdate = true;

    for (const l of this.labels) {
      l.age += dt;
      l.sprite.position.y += dt * 0.6;
      const pop = Math.min(1, l.age * 9);
      l.sprite.scale.set(l.size * 4 * pop, l.size * pop, 1);
      l.sprite.material.opacity = Math.min(1, (1.1 - l.age) * 3);
    }
    while (this.labels[0] && this.labels[0].age > 1.1) this.drop(this.labels.shift());
  }
}
