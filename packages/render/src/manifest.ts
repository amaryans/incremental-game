// assets/manifest.json: maps each part id and tier to sprite layers, anchors
// and draw order (docs/SPEC.md, "AI art pipeline"). Parts with no entry are
// drawn as flat palette shapes, so code never blocks on art.

/** Code-driven motion for a layer: gears and fans spin, pendulums swing. */
export type LayerMotion =
  | { kind: "spin"; turnsPerSecond: number }
  | { kind: "swing"; amplitudeDeg: number; periodSeconds: number };

export interface SpriteLayer {
  /** Image path relative to the manifest file. */
  src: string;
  /** Texture anchor, 0..1 of the image (0,0 = top-left). */
  anchor: { x: number; y: number };
  /** Where the anchor sits, in footprint cells from the unrotated footprint's top-left. */
  at: { x: number; y: number };
  /** Draw order within the part; higher draws on top. */
  z: number;
  motion?: LayerMotion;
}

export interface Manifest {
  version: 1;
  /** Source art resolution: pixels per grid cell. */
  cellPx: number;
  /** part id -> tier ("1" | "2" | "3") -> layers */
  parts: Record<string, Partial<Record<"1" | "2" | "3", { layers: SpriteLayer[] }>>>;
}

export const EMPTY_MANIFEST: Manifest = { version: 1, cellPx: 128, parts: {} };

function bad(path: string, msg: string): never {
  throw new Error(`assets/manifest.json: ${path} ${msg}`);
}

function num(v: unknown, path: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) bad(path, "must be a number");
  return v;
}

function point(v: unknown, path: string, fallback?: { x: number; y: number }): { x: number; y: number } {
  if (v === undefined && fallback) return fallback;
  if (typeof v !== "object" || v === null) bad(path, "must be { x, y }");
  const o = v as Record<string, unknown>;
  return { x: num(o["x"], `${path}.x`), y: num(o["y"], `${path}.y`) };
}

function motion(v: unknown, path: string): LayerMotion | undefined {
  if (v === undefined) return undefined;
  const o = (typeof v === "object" && v !== null ? v : bad(path, "must be an object")) as Record<string, unknown>;
  if (o["kind"] === "spin") return { kind: "spin", turnsPerSecond: num(o["turnsPerSecond"], `${path}.turnsPerSecond`) };
  if (o["kind"] === "swing") {
    const periodSeconds = num(o["periodSeconds"], `${path}.periodSeconds`);
    if (periodSeconds <= 0) bad(`${path}.periodSeconds`, "must be positive");
    return { kind: "swing", amplitudeDeg: num(o["amplitudeDeg"], `${path}.amplitudeDeg`), periodSeconds };
  }
  return bad(`${path}.kind`, 'must be "spin" or "swing"');
}

/** Validates manifest JSON. Throws with the offending path. */
export function parseManifest(json: unknown): Manifest {
  const j = (typeof json === "object" && json !== null ? json : bad("", "must be an object")) as Record<string, unknown>;
  if (j["version"] !== 1) bad("version", "must be 1");
  const cellPx = num(j["cellPx"], "cellPx");
  const partsIn = j["parts"];
  if (typeof partsIn !== "object" || partsIn === null) bad("parts", "must be an object");
  const parts: Manifest["parts"] = {};
  for (const [id, tiersIn] of Object.entries(partsIn)) {
    if (typeof tiersIn !== "object" || tiersIn === null) bad(`parts.${id}`, "must be an object");
    const tiers: Manifest["parts"][string] = {};
    for (const [tier, entry] of Object.entries(tiersIn as Record<string, unknown>)) {
      const path = `parts.${id}.${tier}`;
      if (tier !== "1" && tier !== "2" && tier !== "3") bad(path, "tier must be 1, 2 or 3");
      const layersIn = (entry as { layers?: unknown } | null)?.layers;
      if (!Array.isArray(layersIn) || layersIn.length === 0) bad(`${path}.layers`, "must be a non-empty array");
      tiers[tier] = {
        layers: layersIn.map((l: unknown, i): SpriteLayer => {
          const lp = `${path}.layers[${i}]`;
          const o = (typeof l === "object" && l !== null ? l : bad(lp, "must be an object")) as Record<string, unknown>;
          if (typeof o["src"] !== "string" || o["src"] === "") bad(`${lp}.src`, "must be a path");
          const layer: SpriteLayer = {
            src: o["src"],
            anchor: point(o["anchor"], `${lp}.anchor`, { x: 0, y: 0 }),
            at: point(o["at"], `${lp}.at`, { x: 0, y: 0 }),
            z: o["z"] === undefined ? i : num(o["z"], `${lp}.z`),
          };
          const m = motion(o["motion"], `${lp}.motion`);
          if (m) layer.motion = m;
          return layer;
        }),
      };
    }
    parts[id] = tiers;
  }
  return { version: 1, cellPx, parts };
}

/**
 * Layers for a part at a tier, in draw order. A missing tier falls back to the
 * nearest lower tier that has art; no art at all returns null (draw flat shapes).
 */
export function layersFor(manifest: Manifest, partId: string, tier: 1 | 2 | 3): SpriteLayer[] | null {
  const tiers = manifest.parts[partId];
  if (!tiers) return null;
  for (let t = tier; t >= 1; t--) {
    const entry = tiers[String(t) as "1" | "2" | "3"];
    if (entry) return [...entry.layers].sort((a, b) => a.z - b.z);
  }
  return null;
}

/** Every image the manifest references, deduplicated, for preloading. */
export function manifestSources(manifest: Manifest): string[] {
  const out = new Set<string>();
  for (const tiers of Object.values(manifest.parts)) {
    for (const entry of Object.values(tiers)) for (const l of entry?.layers ?? []) out.add(l.src);
  }
  return [...out].sort();
}

/** Rotation in radians of a layer with code-driven motion at animation time `t` seconds. */
export function layerAngle(motion: LayerMotion | undefined, t: number): number {
  if (!motion) return 0;
  if (motion.kind === "spin") return t * motion.turnsPerSecond * Math.PI * 2;
  return (motion.amplitudeDeg * Math.PI) / 180 * Math.sin((t / motion.periodSeconds) * Math.PI * 2);
}
