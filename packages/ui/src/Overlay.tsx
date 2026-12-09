// React overlay: HUD, part tray, run controls, machine codes and the
// completion screen. Sends commands to the GameController; reads its store.
// The canvas underneath belongs to the renderer.
import { useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { partDef } from "@rube/core";
import type { PartId } from "@rube/core";
import { SPEEDS } from "./controller/GameController.js";
import type { GameController } from "./controller/GameController.js";
import { useStore } from "./store.js";

const ICONS: Record<string, ReactElement> = {
  source: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <path d="M4 5 H30 L20 22 H14 Z" fill="#B08D57" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round" />
      <rect x="13" y="21" width="8" height="8" fill="#B87333" stroke="#2B2622" strokeWidth="2" />
      <circle cx="17" cy="11" r="3.5" fill="#C9CCD1" stroke="#2B2622" strokeWidth="1.5" />
    </svg>
  ),
  ramp: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <path d="M2 9 L32 22 L32 27 L2 14 Z" fill="#B08D57" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="9" cy="6" r="3.5" fill="#C9CCD1" stroke="#2B2622" strokeWidth="1.5" />
    </svg>
  ),
  bin: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <path d="M4 6 H8 V26 H26 V6 H30 V30 H4 Z" fill="#B87333" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="17" cy="20" r="4.5" fill="#F2C14E" stroke="#2B2622" strokeWidth="1.5" />
    </svg>
  ),
  funnel: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <path d="M2 6 L6 6 L16 20 L16 30 L13 30 L13 21 Z" fill="#B08D57" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round" />
      <path d="M32 6 L28 6 L18 20 L18 30 L21 30 L21 21 Z" fill="#B08D57" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  ),
  bumper: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <circle cx="17" cy="17" r="11" fill="#B87333" stroke="#2B2622" strokeWidth="2" />
      <circle cx="17" cy="17" r="5" fill="#F2C14E" stroke="#2B2622" strokeWidth="1.5" />
    </svg>
  ),
  splitter: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <rect x="5" y="24" width="24" height="4" fill="#B08D57" stroke="#2B2622" strokeWidth="2" />
      <path d="M17 6 V18 M17 18 L8 14 M17 18 L26 14" stroke="#4F8A7B" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  ),
  domino: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <rect x="2" y="27" width="30" height="4" fill="#B08D57" stroke="#2B2622" strokeWidth="1.5" />
      <path d="M5 27 L11 13 L13 14 L7 27 Z" fill="#E8DCC2" stroke="#2B2622" strokeWidth="1.5" />
      <rect x="16" y="11" width="3" height="16" fill="#E8DCC2" stroke="#2B2622" strokeWidth="1.5" />
      <rect x="25" y="11" width="3" height="16" fill="#E8DCC2" stroke="#2B2622" strokeWidth="1.5" />
    </svg>
  ),
  seesaw: (
    <svg className="rube-icon" viewBox="0 0 34 34">
      <path d="M17 19 L23 30 L11 30 Z" fill="#B87333" stroke="#2B2622" strokeWidth="2" strokeLinejoin="round" />
      <path d="M2 23 L32 13 L32 16 L2 26 Z" fill="#B08D57" stroke="#2B2622" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="28" cy="9" r="3.5" fill="#C9CCD1" stroke="#2B2622" strokeWidth="1.5" />
    </svg>
  ),
};


const fmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
/** Whole coins in hand (combo payouts can leave fractions, which still count toward the next coin). */
const coinsText = (n: number) => fmt.format(Math.floor(n + 1e-9));

function Coin() {
  return <span className="rube-coin" />;
}

function Hud({ game }: { game: GameController }) {
  const s = useStore(game.store, (s) => s);
  const seconds = (s.tick / 60).toFixed(1);
  const pct = Math.min(100, (s.delivered / s.goal) * 100);
  return (
    <div className="rube-panel rube-hud">
      <span className="rube-title">RUBE</span>
      <span className="rube-coins" title="Coins">
        <Coin />
        <span data-testid="coins">{coinsText(s.coins)}</span>
      </span>
      {s.mode === "run" ? (
        <>
          <span className="rube-stat" data-testid="run-coins">
            this run +{coinsText(s.runCoins)}
          </span>
          {s.runCombo >= 2 && <span className="rube-stat rube-combo">best combo ×{s.runCombo}</span>}
          <span className="rube-stat">{seconds} s</span>
          <span className="rube-stat">{fmt.format(s.marbles)} marbles</span>
        </>
      ) : (
        <span className="rube-stat">
          {s.partCount} {s.partCount === 1 ? "part" : "parts"} placed
        </span>
      )}
      <span className="rube-goal" title="Deliver coins to the Grand Contraption to finish the Garage">
        <span className="rube-goal-label">Grand Contraption</span>
        <span className="rube-goal-bar">
          <span className="rube-goal-fill" style={{ width: `${pct}%` }} />
        </span>
        <span className="rube-stat" data-testid="delivered">
          {fmt.format(s.delivered)} / {fmt.format(s.goal)}
        </span>
        <button className="rube-btn small" data-testid="deliver" disabled={s.completed || s.coins < 1} onClick={() => game.deliver()}>
          {s.completed ? "Delivered" : "Deliver"}
        </button>
      </span>
      <button className="rube-btn small" onClick={() => game.toggleSound()} title="Sound on or off" data-testid="sound">
        {s.sound ? "♪ on" : "♪ off"}
      </button>
      <span className={`rube-mode ${s.mode}`}>{s.mode === "build" ? "Build mode" : s.paused ? "Paused" : "Running"}</span>
    </div>
  );
}

function TrayOptions({ game }: { game: GameController }) {
  const tool = useStore(game.store, (s) => s.tool);
  if (!tool) return null;
  const toggle = (label: string, on: boolean, onClick: () => void, title = "") => (
    <button key={label} className={`rube-btn small${on ? " on" : ""}`} onClick={onClick} title={title}>
      {label}
    </button>
  );
  const flip = toggle(tool.part === "seesaw" ? "start right" : "flip", tool.config["flip"] === 1, () => game.flip(), "Mirror (F)");
  switch (tool.part) {
    case "ramp":
      return (
        <div className="rube-options">
          {[1, 2, 3, 4].map((n) => toggle(String(n), tool.config["length"] === n, () => game.setToolConfig("length", n)))}
          {flip}
        </div>
      );
    case "splitter":
      return (
        <div className="rube-options">
          {toggle("L R", tool.config["pattern"] === 0, () => game.setToolConfig("pattern", 0), "Pattern (P)")}
          {toggle("L L R", tool.config["pattern"] === 1, () => game.setToolConfig("pattern", 1), "Pattern (P)")}
          {flip}
        </div>
      );
    case "domino":
    case "seesaw":
      return <div className="rube-options">{flip}</div>;
    default:
      return null;
  }
}

function Tray({ game }: { game: GameController }) {
  const mode = useStore(game.store, (s) => s.mode);
  const tool = useStore(game.store, (s) => s.tool);
  const hasSource = useStore(game.store, (s) => s.hasSource);
  const canUndo = useStore(game.store, (s) => s.canUndo);
  const canRedo = useStore(game.store, (s) => s.canRedo);
  const coins = useStore(game.store, (s) => s.coins);
  const costs = useStore(game.store, (s) => s.costs);
  const tiers = useStore(game.store, (s) => s.tiers);
  const tierPrices = useStore(game.store, (s) => s.tierPrices);
  const building = mode === "build";
  return (
    <div className="rube-panel rube-tray">
      <h2>Parts</h2>
      {game.tray.map((id: PartId, i) => {
        const active = tool?.part === id;
        const cost = costs[id] ?? 0;
        const tier = tiers[id] ?? 1;
        const tierPrice = tierPrices[id] ?? null;
        const disabled = !building || (id === "source" && hasSource);
        return (
          <div key={id}>
            <div className="rube-row">
              <button
                className={`rube-item${active ? " active" : ""}${cost > coins ? " poor" : ""}`}
                disabled={disabled}
                data-testid={`tray-${id}`}
                title={id === "source" && hasSource ? "One Marble Source per machine" : `Place a ${partDef(id).name} (${cost} coins)`}
                onClick={() => game.selectTool(active ? null : id)}
              >
                {ICONS[id]}
                <span className="label">
                  <span className="name">{partDef(id).name}</span>
                  <span className="cost">{cost === 0 ? "free" : `${cost} coins`}</span>
                </span>
                <span className="key">{i + 1}</span>
              </button>
              <button
                className="rube-tier"
                disabled={!building || tierPrice === null}
                data-testid={`tier-${id}`}
                title={tierPrice === null ? `${partDef(id).name}: top tier` : `Upgrade every ${partDef(id).name} to tier ${tier + 1} for ${tierPrice} coins`}
                onClick={() => game.upgrade(id)}
              >
                <span className="pips">{"●".repeat(tier) + "○".repeat(3 - tier)}</span>
                <span className="price">{tierPrice === null ? "max" : `↑${tierPrice}`}</span>
              </button>
            </div>
            {active && <TrayOptions game={game} />}
          </div>
        );
      })}
      <div className="rube-options">
        <button className="rube-btn small" disabled={!building} onClick={() => game.rotate()} title="Rotate (R)">
          ⟳ rotate
        </button>
        <button className="rube-btn small" disabled={!building || !canUndo} onClick={() => game.undo()} title="Undo (Ctrl+Z)">
          undo
        </button>
        <button className="rube-btn small" disabled={!building || !canRedo} onClick={() => game.redo()} title="Redo (Ctrl+Y)">
          redo
        </button>
      </div>
      <div className="rube-help">
        Click places · drag moves · right-click deletes (full refund)
        <br />
        <kbd>R</kbd> rotate · <kbd>F</kbd> flip · <kbd>P</kbd> pattern · <kbd>[</kbd> <kbd>]</kbd> length
        <br />
        <kbd>Ctrl+Z</kbd> undo · <kbd>Ctrl+Y</kbd> redo · <kbd>Space</kbd> run · <kbd>.</kbd> step
      </div>
    </div>
  );
}

function hint(s: ReturnType<GameController["store"]["get"]>): { text: string; bad: boolean } {
  if (s.problem) return { text: s.problem, bad: true };
  if (s.notice) return { text: s.notice, bad: false };
  if (s.mode === "run") return { text: s.loading ? "Loading the workshop…" : "Esc returns to build mode. Coins land as you earn them.", bad: false };
  if (!s.hasSource) return { text: "Start with a Marble Source near the top.", bad: false };
  if (s.partCount < 3) return { text: "Catch the falling marbles with a Ramp, and end them in a Bin.", bad: false };
  if (s.bestCombo < 2) return { text: "Press Run to watch it go. Chain payouts within 2 s for combos.", bad: false };
  return { text: "Press Run to watch it go.", bad: false };
}

function CodeDialog({ game, onClose }: { game: GameController; onClose: () => void }) {
  const [code] = useState(() => game.exportCode());
  const [paste, setPaste] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const out = useRef<HTMLTextAreaElement>(null);
  useEffect(() => out.current?.select(), []);
  const copy = async () => {
    out.current?.select();
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const load = () => {
    const problem = game.importCode(paste);
    setError(problem);
    if (!problem) onClose();
  };
  return (
    <div className="rube-modal" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="rube-panel rube-dialog" data-testid="code-dialog">
        <h2>Machine code</h2>
        <p>Share this machine: paste the code anywhere, and anyone can import it.</p>
        <textarea ref={out} readOnly value={code} rows={3} data-testid="export-code" />
        <div className="rube-options">
          <button className="rube-btn small" onClick={() => void copy()}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <p>Import a machine (it replaces yours; you pay for its parts and get yours refunded, and Undo brings yours back):</p>
        <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={3} placeholder="RUBE1:…" data-testid="import-code" />
        {error && <p className="rube-error">{error}</p>}
        <div className="rube-options">
          <button className="rube-btn" disabled={!paste.trim()} onClick={load} data-testid="import">
            Import
          </button>
          <button className="rube-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function RunBar({ game, openCodes }: { game: GameController; openCodes: () => void }) {
  const s = useStore(game.store, (s) => s);
  const run = s.mode === "run";
  const h = hint(s);
  return (
    <div className="rube-panel rube-bar">
      <button className="rube-btn big" data-testid="run" onClick={() => void game.toggleRun()} disabled={!run && !s.hasSource} title="Space">
        {run ? "■ Build" : "▶ Run"}
      </button>
      <span className="rube-sep" />
      <button className="rube-btn" disabled={!run} onClick={() => game.togglePause()} title="Space">
        {s.paused ? "▶ Play" : "❚❚ Pause"}
      </button>
      <button className="rube-btn" disabled={!run} onClick={() => game.stepOnce()} title="Step one tick (.)">
        Step
      </button>
      <span className="rube-sep" />
      {SPEEDS.map((sp, i) => (
        <button key={sp} className={`rube-btn${s.speed === sp ? " on" : ""}`} onClick={() => game.setSpeed(sp)} title={run ? `Key ${i + 1}` : ""}>
          {sp}x
        </button>
      ))}
      <span className="rube-sep" />
      <button
        className="rube-btn"
        disabled={run || s.expandPrice === null}
        onClick={() => game.expandGrid()}
        data-testid="expand"
        title={s.expandPrice === null ? "The Bench is as big as it gets" : `Add 2 columns to the Bench for ${s.expandPrice} coins`}
      >
        {s.expandPrice === null ? "Bench at max" : `+2 cols · ${fmt.format(s.expandPrice)}`}
      </button>
      <button className="rube-btn" disabled={run} onClick={openCodes} data-testid="codes" title="Export or import a machine code">
        Code
      </button>
      <span className={`rube-msg${h.bad ? " bad" : ""}`} data-testid="hint">
        {h.text}
      </span>
    </div>
  );
}

function Completion({ game }: { game: GameController }) {
  const s = useStore(game.store, (s) => s);
  if (!s.celebrating) return null;
  const minutes = Math.max(1, Math.round(s.runTicks / 3600));
  return (
    <div className="rube-modal">
      <div className="rube-panel rube-dialog rube-complete" data-testid="complete">
        <h2>The Garage is complete!</h2>
        <p>
          You delivered {fmt.format(s.goal)} coins to the Grand Contraption. Somewhere far below the workshop, a very old gear turns for the first time in a
          century.
        </p>
        <ul>
          <li>
            <b>{coinsText(s.earned)}</b> coins earned
          </li>
          <li>
            <b>×{s.bestCombo}</b> best combo
          </li>
          <li>
            <b>{minutes}</b> {minutes === 1 ? "minute" : "minutes"} of machine time
          </li>
          <li>
            <b>{s.partCount}</b> parts in your machine
          </li>
        </ul>
        <p className="rube-note">The Clockworks opens in a later build. Your Garage stays open: keep tinkering.</p>
        <button className="rube-btn big" onClick={() => game.closeCompletion()} autoFocus>
          Keep tinkering
        </button>
      </div>
    </div>
  );
}

export function Overlay({ game }: { game: GameController }) {
  const [codes, setCodes] = useState(false);
  return (
    <div className="rube-overlay">
      <Hud game={game} />
      <Tray game={game} />
      <RunBar game={game} openCodes={() => setCodes(true)} />
      {codes && <CodeDialog game={game} onClose={() => setCodes(false)} />}
      <Completion game={game} />
    </div>
  );
}
