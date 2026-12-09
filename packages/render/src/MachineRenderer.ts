// PixiJS renderer. Reads the Machine (static parts) and Sim snapshots (marbles)
// and never writes to the Sim. Particles, popups and part animation are
// render-only.
import { Application, Assets, Container, Graphics, Sprite, Text, Texture } from "pixi.js";
import type { Machine, PartBodyState, PlacedPart, ShapeSpec, Snapshot, Tier } from "@rube/core";
import { partBounds, partDef, partGeometry } from "@rube/core";
import { interpolateMarbles } from "./interpolate.js";
import type { DrawnMarble } from "./interpolate.js";
import { fitGrid, screenToGrid } from "./layout.js";
import type { GridLayout, Insets } from "./layout.js";
import { EMPTY_MANIFEST, layerAngle, layersFor, manifestSources, parseManifest } from "./manifest.js";
import type { Manifest, SpriteLayer } from "./manifest.js";
import { PALETTE, SOOT_DARK, SOOT_LIGHT, STEEL } from "./palette.js";

export interface Ghost {
  part: PlacedPart;
  valid: boolean;
}

export interface RendererOptions {
  /** URL of assets/manifest.json; sprite paths resolve relative to it. */
  manifestUrl?: string;
  tiers?: Partial<Record<string, Tier>>;
}

interface Popup {
  view: Container;
  age: number;
}

/** A drawn moving part body (a domino, a seesaw plank), posed from snapshots. */
interface Mover {
  part: number;
  body: number;
  view: Graphics;
  /** Rest pose in pixels and radians, shown while building. */
  rest: { x: number; y: number; angle: number };
}

interface AnimatedLayer {
  sprite: Sprite;
  layer: SpriteLayer;
}

const POPUP_SECONDS = 0.9;
const MAX_POPUPS = 80;
/** Coins and multipliers on popups: whole numbers bare, quarters to two places ("1.25", "1.5"). */
export function popupNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, "");
}

const MARBLE_RADIUS = partDef("source").stats["marbleRadius"] ?? 0.2;

export class MachineRenderer {
  private readonly app = new Application();
  private manifest: Manifest = EMPTY_MANIFEST;
  private manifestBase = "";
  private readonly textures = new Map<string, Texture>();
  private tiers: Partial<Record<string, Tier>> = {};

  private readonly world = new Container();
  private readonly backdrop = new Graphics();
  private readonly guides = new Graphics();
  private readonly partsLayer = new Container();
  private readonly marbleLayer = new Container();
  private readonly overlay = new Graphics();
  private readonly ghostLayer = new Container();
  private readonly popupLayer = new Container();

  private machine: Machine = { version: 1, grid: { w: 16, h: 12 }, parts: [] };
  private layout: GridLayout = { cell: 32, originX: 0, originY: 0 };
  private insets: Insets = { left: 0, top: 0, right: 0, bottom: 0 };
  private partViews: Container[] = [];
  private movers: Mover[] = [];
  private readonly moverLayer = new Container();
  private animated: AnimatedLayer[] = [];
  private animTime = 0;

  private marbleTexture: Texture = Texture.WHITE;
  private readonly marbleSprites: Sprite[] = [];
  private prev: Snapshot | null = null;
  private curr: Snapshot | null = null;
  private readonly drawn: DrawnMarble[] = [];

  private ghost: Ghost | null = null;
  private highlight = -1;
  private fixedCount = 0;
  private hidden = -1;
  private showGuides = true;
  private readonly popups: Popup[] = [];

  private constructor(private readonly host: HTMLElement) {}

  static async create(host: HTMLElement, options: RendererOptions = {}): Promise<MachineRenderer> {
    const r = new MachineRenderer(host);
    await r.init(options);
    return r;
  }

  private async init(options: RendererOptions): Promise<void> {
    await this.app.init({
      resizeTo: this.host,
      background: PALETTE.soot,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(2, globalThis.devicePixelRatio || 1),
    });
    this.app.canvas.style.display = "block";
    this.host.appendChild(this.app.canvas);
    this.tiers = options.tiers ?? {};
    this.world.addChild(this.backdrop, this.guides, this.partsLayer, this.moverLayer, this.marbleLayer, this.overlay, this.ghostLayer, this.popupLayer);
    this.app.stage.addChild(this.world);
    this.marbleTexture = this.makeMarbleTexture();
    if (options.manifestUrl) await this.loadManifest(options.manifestUrl);
    this.app.renderer.on("resize", () => this.relayout());
    this.relayout();
  }

  /** Loads the sprite manifest. Any failure leaves flat shapes in place. */
  private async loadManifest(url: string): Promise<void> {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.manifest = parseManifest(await res.json());
      this.manifestBase = new URL(".", new URL(url, globalThis.location.href)).href;
      await Promise.all(
        manifestSources(this.manifest).map(async (src) => {
          try {
            this.textures.set(src, await Assets.load<Texture>(new URL(src, this.manifestBase).href));
          } catch (e) {
            console.warn(`Sprite ${src} failed to load; drawing flat shapes instead.`, e);
          }
        }),
      );
    } catch (e) {
      console.warn("assets/manifest.json could not be loaded; drawing flat shapes.", e);
      this.manifest = EMPTY_MANIFEST;
    }
  }

  get canvas(): HTMLCanvasElement {
    return this.app.canvas;
  }

  /** Space taken by UI panels, so the grid fits beside them. */
  setInsets(insets: Insets): void {
    this.insets = insets;
    this.relayout();
  }

  setMachine(machine: Machine): void {
    const gridChanged = machine.grid.w !== this.machine.grid.w || machine.grid.h !== this.machine.grid.h;
    this.machine = machine;
    if (gridChanged) this.relayout();
    else this.rebuildParts();
  }

  /** Owned tiers (they pick sprite art). */
  setTiers(tiers: Partial<Record<string, Tier>>): void {
    this.tiers = { ...tiers };
    this.rebuildParts();
  }

  /** Show the Source's drop line and other build-mode helpers. */
  setGuides(on: boolean): void {
    this.showGuides = on;
    this.drawGuides();
  }

  setGhost(ghost: Ghost | null): void {
    this.ghost = ghost;
    this.drawGhost();
  }

  setHighlight(index: number): void {
    this.highlight = index;
    this.drawOverlay();
  }

  /** Marks the first `count` parts as fixed (a challenge's layout): bolted plates at their corners. */
  setFixed(count: number): void {
    this.fixedCount = count;
    this.drawOverlay();
  }

  /** Hide one placed part (the one being dragged; its ghost stands in). */
  setHidden(index: number): void {
    if (this.hidden === index) return;
    this.hidden = index;
    this.partViews.forEach((v, i) => (v.visible = i !== index));
    this.drawGuides();
  }

  /** The two latest snapshots; render() interpolates between them. */
  setSnapshots(prev: Snapshot | null, curr: Snapshot | null): void {
    this.prev = prev;
    this.curr = curr;
  }

  /**
   * Floating coin number at a part (render-only juice). The big number is the
   * coins this payout made; from the second payout of a marble's chain a tag
   * under it names the combo step and the multiplier it applied, so a Bin
   * after a Bumper reads "+1.25 / combo 2 · ×1.25", not a Bin bonus.
   */
  payout(partIndex: number, amount: number, combo = 1, multiplier = 1): void {
    const p = this.machine.parts[partIndex];
    if (!p) return;
    if (this.popups.length >= MAX_POPUPS) this.popups.shift()?.view.destroy({ children: true });
    const b = partBounds(p);
    const big = Math.min(1.8, 1 + (combo - 1) * 0.08);
    const size = Math.max(12, Math.round(this.layout.cell * 0.45 * big));
    const hot = combo >= 3;
    const view = new Container();
    const coins = new Text({
      text: `+${popupNumber(amount)}`,
      style: {
        fill: hot ? PALETTE.parchment : PALETTE.gold,
        fontFamily: "Georgia, serif",
        fontWeight: "bold",
        fontSize: size,
        stroke: { color: hot ? PALETTE.copper : PALETTE.soot, width: 3 },
      },
    });
    coins.anchor.set(0.5, 1);
    view.addChild(coins);
    if (combo >= 2) {
      const tag = new Text({
        text: `combo ${combo} · ×${popupNumber(multiplier)}`,
        style: {
          fill: PALETTE.parchment,
          fontFamily: "Georgia, serif",
          fontWeight: "bold",
          fontSize: Math.max(10, Math.round(size * 0.5)),
          stroke: { color: PALETTE.verdigris, width: 3 },
        },
      });
      tag.anchor.set(0.5, 0);
      view.addChild(tag);
    }
    // Fan out a combo's popups so a fast chain (a domino row) stays readable.
    const fan = combo >= 2 ? (((combo - 1) % 5) - 2) * 0.45 : 0;
    view.position.set((b.x + b.w / 2 + fan) * this.layout.cell, b.y * this.layout.cell);
    this.popupLayer.addChild(view);
    this.popups.push({ view, age: 0 });
  }

  /**
   * Draws a frame. `alpha` blends the two snapshots; `animDt` advances part
   * animation (0 while paused or building); `dt` is real frame time for popups.
   */
  render(alpha: number, animDt: number, dt: number): void {
    const cell = this.layout.cell;
    const prev = this.prev?.marbles ?? this.curr?.marbles ?? [];
    const curr = this.curr?.marbles ?? [];
    interpolateMarbles(prev, curr, alpha, this.drawn);
    const diameter = MARBLE_RADIUS * 2 * cell;
    while (this.marbleSprites.length < this.drawn.length) {
      const s = new Sprite(this.marbleTexture);
      s.anchor.set(0.5);
      this.marbleLayer.addChild(s);
      this.marbleSprites.push(s);
    }
    for (let i = 0; i < this.marbleSprites.length; i++) {
      const s = this.marbleSprites[i];
      const m = this.drawn[i];
      if (!s) continue;
      if (!m) {
        s.visible = false;
        continue;
      }
      s.visible = true;
      s.position.set(m.x * cell, m.y * cell);
      s.width = diameter;
      s.height = diameter;
    }

    this.drawMovers(alpha);

    this.animTime += animDt;
    for (const a of this.animated) a.sprite.rotation = layerAngle(a.layer.motion, this.animTime);

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      if (!p) continue;
      p.age += dt;
      const k = p.age / POPUP_SECONDS;
      if (k >= 1) {
        p.view.destroy({ children: true });
        this.popups.splice(i, 1);
        continue;
      }
      p.view.y -= dt * cell * 1.2;
      p.view.alpha = 1 - k * k;
    }
  }

  /** Canvas-relative pixel to fractional grid cell. */
  toGrid(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect();
    return screenToGrid(this.layout, clientX - rect.left, clientY - rect.top);
  }

  /** Fractional grid cell to client (page) pixels; the inverse of toGrid. */
  toClient(x: number, y: number): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect();
    return { x: rect.left + this.layout.originX + x * this.layout.cell, y: rect.top + this.layout.originY + y * this.layout.cell };
  }

  clearPopups(): void {
    for (const p of this.popups) p.view.destroy({ children: true });
    this.popups.length = 0;
  }

  destroy(): void {
    this.app.destroy(true, { children: true });
  }

  // ---------------------------------------------------------------- drawing

  private relayout(): void {
    const { width, height } = this.app.screen;
    this.layout = fitGrid(width, height, this.machine.grid, this.insets);
    this.world.position.set(this.layout.originX, this.layout.originY);
    this.drawBackdrop();
    this.rebuildParts();
    this.drawGhost();
  }

  private makeMarbleTexture(): Texture {
    const g = new Graphics();
    const r = 32;
    g.circle(r, r, r).fill(0x8a8e95);
    g.circle(r - 3, r - 3, r - 5).fill(STEEL);
    g.circle(r - 10, r - 11, r * 0.28).fill({ color: 0xffffff, alpha: 0.75 });
    g.circle(r, r, r - 1).stroke({ width: 2, color: PALETTE.soot, alpha: 0.6 });
    const t = this.app.renderer.generateTexture(g);
    g.destroy();
    return t;
  }

  private drawBackdrop(): void {
    const { w, h } = this.machine.grid;
    const c = this.layout.cell;
    const g = this.backdrop.clear();
    g.rect(-6, -6, w * c + 12, h * c + 12).fill(PALETTE.brass);
    g.rect(-3, -3, w * c + 6, h * c + 6).fill(PALETTE.copper);
    g.rect(0, 0, w * c, h * c).fill(SOOT_LIGHT);
    for (let x = 0; x <= w; x++) g.moveTo(x * c, 0).lineTo(x * c, h * c);
    for (let y = 0; y <= h; y++) g.moveTo(0, y * c).lineTo(w * c, y * c);
    g.stroke({ width: 1, color: PALETTE.parchment, alpha: 0.09 });
    // Rivets at the frame corners.
    for (const [x, y] of [
      [0, 0],
      [w, 0],
      [0, h],
      [w, h],
    ] as const) {
      g.circle(x * c, y * c, 4).fill(PALETTE.gold);
    }
  }

  private rebuildParts(): void {
    for (const v of this.partsLayer.removeChildren()) v.destroy({ children: true });
    for (const v of this.moverLayer.removeChildren()) v.destroy({ children: true });
    this.animated = [];
    this.movers = [];
    this.partViews = this.machine.parts.map((p, i) => {
      const view = this.drawPart(p, false);
      view.visible = i !== this.hidden;
      this.partsLayer.addChild(view);
      return view;
    });
    this.drawGuides();
    this.drawOverlay();
  }

  /** Moving part bodies: at rest in build mode, posed from interpolated snapshots while running. */
  private drawMovers(alpha: number): void {
    const curr = this.curr?.bodies;
    const prev = this.prev?.bodies ?? curr;
    const c = this.layout.cell;
    for (let i = 0; i < this.movers.length; i++) {
      const m = this.movers[i];
      if (!m) continue;
      m.view.visible = m.part !== this.hidden;
      const a = curr?.[i];
      if (!a || a.part !== m.part || a.body !== m.body) {
        m.view.position.set(m.rest.x, m.rest.y);
        m.view.rotation = m.rest.angle;
        continue;
      }
      const b: PartBodyState = prev?.[i] ?? a;
      m.view.position.set((b.x + (a.x - b.x) * alpha) * c, (b.y + (a.y - b.y) * alpha) * c);
      m.view.rotation = b.angle + (a.angle - b.angle) * alpha;
    }
  }

  /** One part: sprites from the manifest if it has art, otherwise flat shapes from its colliders. */
  private drawPart(p: PlacedPart, isGhost: boolean): Container {
    const c = this.layout.cell;
    const b = partBounds(p);
    const view = new Container();
    view.position.set(b.x * c, b.y * c);
    const layers = layersFor(this.manifest, p.part, this.tiers[p.part] ?? 1);
    const textures = layers?.map((l) => this.textures.get(l.src));
    if (layers && textures?.every((t) => t)) {
      view.addChild(this.spriteLayers(p, layers, isGhost));
    } else {
      view.addChild(this.flatPart(p, isGhost));
    }
    return view;
  }

  private spriteLayers(p: PlacedPart, layers: SpriteLayer[], isGhost: boolean): Container {
    const c = this.layout.cell;
    const b = partBounds(p);
    // Unrotated footprint size.
    const w = p.rot % 2 === 0 ? b.w : b.h;
    const h = p.rot % 2 === 0 ? b.h : b.w;
    const inner = new Container();
    const flip = p.config?.["flip"] === 1;
    for (const layer of layers) {
      const tex = this.textures.get(layer.src);
      if (!tex) continue;
      const s = new Sprite(tex);
      s.anchor.set(layer.anchor.x, layer.anchor.y);
      s.position.set(layer.at.x * c, layer.at.y * c);
      s.scale.set(c / this.manifest.cellPx);
      inner.addChild(s);
      if (layer.motion && !isGhost) this.animated.push({ sprite: s, layer });
    }
    if (flip) {
      inner.scale.x = -1;
      inner.x = w * c;
    }
    const outer = new Container();
    outer.addChild(inner);
    // Quarter turns clockwise, matching rotateInFootprint in core.
    outer.rotation = (p.rot * Math.PI) / 2;
    const offsets = [
      [0, 0],
      [h, 0],
      [w, h],
      [0, w],
    ] as const;
    const [ox, oy] = offsets[p.rot];
    outer.position.set(ox * c, oy * c);
    return outer;
  }

  private drawShapes(g: Graphics, p: PlacedPart, shapes: ShapeSpec[], c: number, moving = false): void {
    for (const s of shapes) {
      if (s.sensor && moving) continue; // seesaw sensors are invisible
      const ox = s.offset?.x ?? 0;
      const oy = s.offset?.y ?? 0;
      const color = p.part === "bin" || p.part === "bumper" || (p.part === "seesaw" && !moving) ? PALETTE.copper : p.part === "domino" && moving ? PALETTE.parchment : PALETTE.brass;
      const fill = s.sensor ? { color: SOOT_DARK, alpha: 0.85 } : { color };
      if (s.shape.kind === "polygon") {
        g.poly(s.shape.points.flatMap((pt) => [(pt.x + ox) * c, (pt.y + oy) * c])).fill(fill);
      } else if (s.shape.kind === "box") {
        g.rect((ox - s.shape.halfW) * c, (oy - s.shape.halfH) * c, s.shape.halfW * 2 * c, s.shape.halfH * 2 * c).fill(fill);
      } else {
        g.circle(ox * c, oy * c, s.shape.radius * c).fill(fill);
      }
      if (!s.sensor) g.stroke({ width: 1.5, color: PALETTE.soot, alpha: 0.8 });
    }
  }

  private flatPart(p: PlacedPart, isGhost: boolean): Container {
    const c = this.layout.cell;
    const root = new Container();
    const g = new Graphics();
    root.addChild(g);
    const b = partBounds(p);
    if (p.part === "source") {
      // A hopper with an outlet at the cell centre (where marbles appear).
      g.poly([0.08 * c, 0.1 * c, 0.92 * c, 0.1 * c, 0.62 * c, 0.62 * c, 0.38 * c, 0.62 * c]).fill(PALETTE.brass).stroke({ width: 2, color: PALETTE.soot });
      g.rect(0.4 * c, 0.6 * c, 0.2 * c, 0.22 * c).fill(PALETTE.copper).stroke({ width: 2, color: PALETTE.soot });
      return root;
    }
    const geometry = partGeometry(p, this.tiers[p.part] ?? 1);
    this.drawShapes(g, p, geometry.statics, c);
    if (!isGhost) {
      // Moving bodies get their own Graphics, positioned in world cells by drawMovers.
      const index = this.machine.parts.indexOf(p);
      geometry.moving.forEach((m, body) => {
        const view = new Graphics();
        this.drawShapes(view, p, m.shapes, c, true);
        const rest = { x: (b.x + m.origin.x) * c, y: (b.y + m.origin.y) * c, angle: m.angle };
        view.position.set(rest.x, rest.y);
        view.rotation = rest.angle;
        this.moverLayer.addChild(view);
        this.movers.push({ part: index, body, view, rest });
      });
    } else {
      for (const m of geometry.moving) {
        const view = new Graphics();
        this.drawShapes(view, p, m.shapes, c, true);
        view.position.set(m.origin.x * c, m.origin.y * c);
        view.rotation = m.angle;
        root.addChild(view);
      }
    }
    if (p.part === "bumper") {
      const r = (partDef("bumper").stats["radius"] ?? 0.3) * c;
      g.circle(0.5 * c, 0.5 * c, r * 0.45).fill(PALETTE.gold).stroke({ width: 1.5, color: PALETTE.soot });
    }
    if (p.part === "splitter") {
      // Which way the next marble goes is state; show the pattern instead.
      const pattern = p.config?.["pattern"] === 1 ? "LLR" : "LR";
      const flip = p.config?.["flip"] === 1;
      const label = flip ? pattern.replace(/L/g, "x").replace(/R/g, "L").replace(/x/g, "R") : pattern;
      const t = new Text({ text: label, style: { fill: PALETTE.verdigris, fontFamily: "Georgia, serif", fontWeight: "bold", fontSize: Math.max(8, Math.round(c * 0.26)) } });
      t.anchor.set(0.5, 0.5);
      t.position.set(0.5 * c, 0.55 * c);
      root.addChild(t);
    }
    if (p.part === "bin") {
      // Gold coin mark on the bin face so bins read as "pays out".
      g.circle(b.w * 0.5 * c, b.h * 0.68 * c, 0.12 * c).fill(PALETTE.gold).stroke({ width: 1.5, color: PALETTE.soot });
    }
    return root;
  }

  /** Dotted drop line under the Source so the first ramp is easy to place. */
  private drawGuides(): void {
    const g = this.guides.clear();
    if (!this.showGuides) return;
    const c = this.layout.cell;
    this.machine.parts.forEach((p, i) => {
      if (p.part !== "source" || i === this.hidden) return;
      this.dropLine(g, p, c, PALETTE.gold, 0.45);
    });
  }

  private dropLine(g: Graphics, p: PlacedPart, c: number, color: number, alpha: number): void {
    const b = partBounds(p);
    const x = b.x + b.w / 2;
    let end = this.machine.grid.h;
    for (let y = b.y + b.h; y < this.machine.grid.h; y++) {
      const blocker = this.machine.parts.some((q, i) => {
        if (q === p || i === this.hidden) return false;
        const r = partBounds(q);
        return Math.floor(x) >= r.x && Math.floor(x) < r.x + r.w && y >= r.y && y < r.y + r.h;
      });
      if (blocker) {
        end = y + 0.5;
        break;
      }
    }
    for (let y = b.y + b.h * 0.85; y < end; y += 0.3) g.circle(x * c, y * c, Math.max(1.5, c * 0.04)).fill({ color, alpha });
  }

  private drawOverlay(): void {
    const g = this.overlay.clear();
    const c = this.layout.cell;
    const r = Math.max(2, c * 0.07);
    for (let i = 0; i < this.fixedCount; i++) {
      const fp = this.machine.parts[i];
      if (!fp) continue;
      const b = partBounds(fp);
      g.rect(b.x * c + 1, b.y * c + 1, b.w * c - 2, b.h * c - 2).stroke({ width: 1, color: PALETTE.brass, alpha: 0.5 });
      for (const [x, y] of [
        [b.x, b.y],
        [b.x + b.w, b.y],
        [b.x, b.y + b.h],
        [b.x + b.w, b.y + b.h],
      ] as const) {
        const dx = x === b.x ? 1 : -1;
        const dy = y === b.y ? 1 : -1;
        g.circle(x * c + dx * r * 1.8, y * c + dy * r * 1.8, r).fill(PALETTE.brass).stroke({ width: 1, color: PALETTE.soot });
      }
    }
    const p = this.machine.parts[this.highlight];
    if (!p) return;
    const b = partBounds(p);
    g.rect(b.x * c - 2, b.y * c - 2, b.w * c + 4, b.h * c + 4).stroke({ width: 2, color: PALETTE.verdigris });
  }

  private drawGhost(): void {
    for (const v of this.ghostLayer.removeChildren()) v.destroy({ children: true });
    const ghost = this.ghost;
    if (!ghost) return;
    const c = this.layout.cell;
    let bounds;
    try {
      bounds = partBounds(ghost.part);
    } catch {
      return;
    }
    const frame = new Graphics();
    const color = ghost.valid ? PALETTE.verdigris : PALETTE.signalRed;
    frame.rect(bounds.x * c, bounds.y * c, bounds.w * c, bounds.h * c).fill({ color, alpha: 0.22 }).stroke({ width: 2, color, alpha: 0.9 });
    this.ghostLayer.addChild(frame);
    let view: Container | null = null;
    try {
      view = this.drawPart(ghost.part, true);
    } catch {
      // Invalid config (e.g. a ramp too long): the red frame alone says it.
    }
    if (view) {
      view.alpha = 0.6;
      if (!ghost.valid) view.tint = PALETTE.signalRed;
      this.ghostLayer.addChild(view);
    }
    if (ghost.valid && ghost.part.part === "source") {
      const g = new Graphics();
      this.dropLine(g, ghost.part, c, PALETTE.gold, 0.6);
      this.ghostLayer.addChild(g);
    }
  }
}
