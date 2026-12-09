// The level editor's panel (dev only): edit a challenge's settings next to the
// sandbox, where the placed parts become its fixed layout. Playtest runs it as
// a real challenge (nothing is recorded); a three-star solve can set the star
// thresholds and becomes the reference solution the tests replay.
import { CHALLENGES, challengeDef, challengeMachine, partDef, solutionCost } from "@rube/core";
import type { PlacedPart } from "@rube/core";
import { createStore, useStore } from "@rube/ui";
import type { GameController, Store } from "@rube/ui";
import { useState } from "react";
import { TRAY_PARTS, buildChallenge, draftFromChallenge, newDraft } from "./draft.js";
import type { EditorDraft, TargetType } from "./draft.js";
import { formatChallengeJson } from "./format.js";

export interface EditorState {
  draft: EditorDraft;
  /** The last playtest run that met its target: its parts and their cost. */
  solve: { parts: PlacedPart[]; cost: number; footprint: number; stars: number } | null;
  message: string | null;
}

export function createEditorStore(): Store<EditorState> {
  return createStore<EditorState>({ draft: newDraft(), solve: null, message: null });
}

/** Keeps the latest successful playtest solve (the panel is unmounted while a playtest runs). */
export function watchPlaytests(game: GameController, store: Store<EditorState>): () => void {
  return game.store.subscribe(() => {
    const s = game.state;
    if (!s.result || !s.challenge?.playtest || !s.result.met) return;
    const parts = s.result.solution;
    if (store.get().solve?.parts === parts) return;
    const cost = solutionCost(parts);
    store.set({ solve: { parts, cost: cost.parts, footprint: cost.footprint, stars: s.result.stars } });
  });
}

const TARGETS: { type: TargetType; label: string }[] = [
  { type: "coinsInWindow", label: "Coins in window" },
  { type: "allBinsHit", label: "Every Bin hit" },
  { type: "comboAtLeast", label: "Combo at least" },
];

function NumberField({ label, value, onChange, min = 0, step = 1 }: { label: string; value: number; onChange: (n: number) => void; min?: number; step?: number }) {
  return (
    <label className="le-field">
      <span>{label}</span>
      <input type="number" min={min} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function EditorPanel({ game, store, save }: { game: GameController; store: Store<EditorState>; save?: (id: string, text: string, solution?: PlacedPart[]) => Promise<string> }) {
  const st = useStore(store, (s) => s);
  const grid = useStore(game.store, (s) => s.grid);
  const mode = useStore(game.store, (s) => s.mode);
  useStore(game.store, (s) => s.partCount);
  const [copied, setCopied] = useState(false);
  const d = st.draft;
  const set = (patch: Partial<EditorDraft>) => store.set({ draft: { ...d, ...patch }, message: null });
  const built = buildChallenge(d, game.machine);
  const problem = typeof built === "string" ? built : null;
  const text = typeof built === "string" ? "" : formatChallengeJson(built.json);
  const building = mode === "build";

  const load = (id: string) => {
    if (!id) {
      store.set({ draft: newDraft(), solve: null, message: "New challenge" });
      game.enterDesign({ version: 1, grid: { w: 12, h: 10 }, parts: [] });
      return;
    }
    const def = challengeDef(id);
    store.set({ draft: draftFromChallenge(def), solve: null, message: `Loaded ${def.id}` });
    game.enterDesign(challengeMachine(def, []));
  };
  const resize = (w: number, h: number) => {
    const why = game.setDesignGrid(w, h);
    if (why) store.set({ message: why });
  };
  const useSolve = () => {
    if (!st.solve) return;
    set({ partsCostMax: st.solve.cost, footprintMax: st.solve.footprint });
  };
  const doSave = async () => {
    if (!save || typeof built === "string") return;
    const solve = st.solve && st.solve.cost <= d.partsCostMax && st.solve.footprint <= d.footprintMax ? st.solve.parts : undefined;
    store.set({ message: await save(d.id, text, solve) });
  };
  const copy = async () => {
    await navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };

  return (
    <div className="rube-panel le-panel" data-testid="level-editor">
      <h2>Level editor · dev only</h2>
      <label className="le-field">
        <span>Open</span>
        <select onChange={(e) => load(e.target.value)} defaultValue="" disabled={!building}>
          <option value="">New challenge…</option>
          {CHALLENGES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id}: {c.title}
            </option>
          ))}
        </select>
      </label>
      <label className="le-field">
        <span>Id</span>
        <input value={d.id} onChange={(e) => set({ id: e.target.value })} />
      </label>
      <label className="le-field">
        <span>Title</span>
        <input value={d.title} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label className="le-field">
        <span>Note</span>
        <input value={d.note} placeholder="A line from a society member" onChange={(e) => set({ note: e.target.value })} />
      </label>
      <div className="le-row">
        <NumberField label="Grid w" value={grid.w} min={4} onChange={(w) => resize(w, grid.h)} />
        <NumberField label="h" value={grid.h} min={4} onChange={(h) => resize(grid.w, h)} />
      </div>
      <p className="le-hint">Every part on the grid is fixed in the challenge. The Source is required.</p>
      <label className="le-field">
        <span>Target</span>
        <select value={d.targetType} onChange={(e) => set({ targetType: e.target.value as TargetType })}>
          {TARGETS.map((t) => (
            <option key={t.type} value={t.type}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <div className="le-row">
        {d.targetType === "coinsInWindow" && <NumberField label="Coins" value={d.coins} min={1} onChange={(coins) => set({ coins })} />}
        {d.targetType === "comboAtLeast" && <NumberField label="Combo" value={d.combo} min={1} onChange={(combo) => set({ combo })} />}
        <NumberField label="Seconds" value={d.windowSeconds} min={1} onChange={(windowSeconds) => set({ windowSeconds })} />
      </div>
      <div className="le-tray">
        <span>Tray</span>
        {TRAY_PARTS.map((id) => (
          <label key={id} className="le-tray-item" title={partDef(id).name}>
            {partDef(id).name}
            <input type="number" min={0} max={9} value={d.tray[id] ?? 0} onChange={(e) => set({ tray: { ...d.tray, [id]: Number(e.target.value) } })} />
          </label>
        ))}
      </div>
      <div className="le-row">
        <NumberField label="★ Parts ≤" value={d.partsCostMax} onChange={(partsCostMax) => set({ partsCostMax })} />
        <NumberField label="★ Footprint ≤" value={d.footprintMax} onChange={(footprintMax) => set({ footprintMax })} />
      </div>
      <div className="le-row">
        {[0, 1, 2].map((i) => (
          <NumberField
            key={i}
            label={`Blueprints ★${i + 1}`}
            value={d.blueprints[i] ?? 0}
            onChange={(n) => {
              const blueprints: [number, number, number] = [...d.blueprints];
              blueprints[i] = n;
              set({ blueprints });
            }}
          />
        ))}
      </div>
      {problem && <p className="rube-error">{problem}</p>}
      {st.solve && (
        <p className="le-hint">
          Last playtest solve: Parts {st.solve.cost}, Footprint {st.solve.footprint} ({st.solve.stars}★).{" "}
          <button className="rube-btn small" onClick={useSolve}>
            Use for star thresholds
          </button>
        </p>
      )}
      <div className="rube-options">
        <button className="rube-btn" data-testid="playtest" disabled={!!problem || !building} onClick={() => typeof built !== "string" && game.playtest(built.def)}>
          Playtest
        </button>
        <button className="rube-btn" data-testid="save-challenge" disabled={!!problem || !save} onClick={() => void doSave()}>
          Save to data/challenges
        </button>
        <button className="rube-btn" disabled={!!problem} onClick={() => void copy()}>
          {copied ? "Copied" : "Copy JSON"}
        </button>
      </div>
      {st.message && <p className="le-message">{st.message}</p>}
      <textarea readOnly value={text} rows={8} data-testid="challenge-json" />
    </div>
  );
}

export const EDITOR_CSS = `
.le-panel { position: absolute; top: 10px; right: 10px; bottom: 10px; width: 320px; padding: 10px 12px; display: flex; flex-direction: column; gap: 5px; overflow-y: auto; box-sizing: border-box; font-size: 13px; }
.le-panel h2 { margin: 0 0 4px; font-size: 15px; color: #B87333; letter-spacing: 0.08em; text-transform: uppercase; }
.le-field { display: flex; align-items: center; gap: 6px; }
.le-field > span { min-width: 54px; }
.le-field input, .le-field select, .le-tray input { font: inherit; background: #F4ECD8; border: 2px solid #B08D57; border-radius: 4px; padding: 1px 4px; color: #2B2622; min-width: 0; flex: 1; }
.le-field input[type=number] { width: 56px; flex: none; }
.le-row { display: flex; gap: 8px; flex-wrap: wrap; }
.le-tray { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 10px; align-items: center; }
.le-tray > span { grid-column: 1 / -1; font-weight: bold; }
.le-tray-item { display: flex; justify-content: space-between; align-items: center; gap: 4px; }
.le-tray-item input { width: 40px; flex: none; }
.le-hint { margin: 0; font-size: 12px; font-style: italic; opacity: 0.85; }
.le-message { margin: 0; font-size: 12px; color: #4F8A7B; font-weight: bold; }
.le-panel textarea { font: 11px "Courier New", monospace; background: #F4ECD8; border: 2px solid #B08D57; border-radius: 4px; resize: vertical; min-height: 120px; }
`;
