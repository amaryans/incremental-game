// Stand-in materials in the spec's palette, plus textures painted in code so
// the room needs no art files.
import * as THREE from "three";

export const COLORS = {
  brass: 0xb08d57,
  copper: 0xb87333,
  soot: 0x2b2622,
  parchment: 0xe8dcc2,
  verdigris: 0x4f8a7b,
  gold: 0xf2c14e,
  red: 0xc0392b,
  steel: 0xc9ccd1,
  walnut: 0x6b4429,
} as const;

const metal = (color: number, roughness: number) => new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness });
const matte = (color: number, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });

export const MAT = {
  brass: metal(COLORS.brass, 0.34),
  copper: metal(COLORS.copper, 0.36),
  gold: metal(COLORS.gold, 0.25),
  steel: metal(COLORS.steel, 0.16),
  iron: new THREE.MeshStandardMaterial({ color: 0x4a443e, metalness: 0.7, roughness: 0.55 }),
  walnut: matte(COLORS.walnut, 0.65),
  parchment: matte(COLORS.parchment, 0.6),
  verdigris: matte(COLORS.verdigris, 0.5),
  red: matte(COLORS.red, 0.45),
  soot: matte(COLORS.soot),
  glass: new THREE.MeshStandardMaterial({ color: 0x8fd0bd, transparent: true, opacity: 0.22, roughness: 0.1, depthWrite: false }),
  lamp: new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffb050, emissiveIntensity: 2.4 }),
  ghostOk: new THREE.MeshStandardMaterial({ color: 0x6fd0b6, emissive: 0x2f8a72, transparent: true, opacity: 0.6, depthWrite: false }),
  ghostBad: new THREE.MeshStandardMaterial({ color: 0xe05544, emissive: 0x9c2417, transparent: true, opacity: 0.6, depthWrite: false }),
};

function painted(size: number, repeatX: number, repeatY: number, paint: (g: CanvasRenderingContext2D, rnd: () => number) => void): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("No 2D canvas");
  let seed = 7;
  paint(g, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Warm grey-brown brick; one tile is 4 bricks by 8 courses. */
export function brick(repeatX: number, repeatY: number): THREE.Material {
  const map = painted(512, repeatX, repeatY, (g, rnd) => {
    g.fillStyle = "#3a312a";
    g.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) {
      for (let i = -1; i < 5; i++) {
        const v = Math.floor(rnd() * 22);
        g.fillStyle = `rgb(${92 + v},${66 + v},${52 + v * 0.7})`;
        g.fillRect(i * 128 + (row % 2) * 64 + 3, row * 64 + 3, 122, 58);
      }
    }
  });
  return new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
}

/** Worn floorboards running along x. */
export function planks(repeatX: number, repeatY: number, base: [number, number, number] = [104, 74, 50]): THREE.Material {
  const map = painted(512, repeatX, repeatY, (g, rnd) => {
    for (let i = 0; i < 8; i++) {
      const v = rnd() * 24 - 12;
      g.fillStyle = `rgb(${base[0] + v},${base[1] + v * 0.8},${base[2] + v * 0.6})`;
      g.fillRect(0, i * 64, 512, 64);
      g.strokeStyle = "rgba(30,20,12,0.22)";
      for (let k = 0; k < 7; k++) {
        const y = i * 64 + rnd() * 64;
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(512, y);
        g.stroke();
      }
      g.fillStyle = "rgba(20,14,9,0.8)";
      g.fillRect(0, i * 64, 512, 3);
      g.fillRect(Math.floor(rnd() * 480), i * 64, 3, 64);
    }
  });
  return new THREE.MeshStandardMaterial({ map, roughness: 0.75 });
}
