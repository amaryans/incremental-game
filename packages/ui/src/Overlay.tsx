// React overlay: HUD, part tray and run controls. Sends commands to the
// GameController; reads its store. The canvas underneath belongs to the renderer.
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
};

const fmt = new Intl.NumberFormat("en-US");

function Hud({ game }: { game: GameController }) {
  const s = useStore(game.store, (s) => s);
  const seconds = (s.tick / 60).toFixed(1);
  return (
    <div className="rube-panel rube-hud">
      <span className="rube-title">RUBE</span>
      <span className="rube-coins" title="Coins">
        <span className="rube-coin" />
        <span data-testid="coins">{fmt.format(s.bank + s.runCoins)}</span>
      </span>
      {s.mode === "run" ? (
        <>
          <span className="rube-stat">this run +{fmt.format(s.runCoins)}</span>
          <span className="rube-stat">{seconds} s</span>
          <span className="rube-stat">{fmt.format(s.marbles)} marbles</span>
        </>
      ) : (
        <span className="rube-stat">
          {s.partCount} {s.partCount === 1 ? "part" : "parts"} placed
        </span>
      )}
      <span className={`rube-mode ${s.mode}`}>{s.mode === "build" ? "Build mode" : s.paused ? "Paused" : "Running"}</span>
    </div>
  );
}

function Tray({ game }: { game: GameController }) {
  const mode = useStore(game.store, (s) => s.mode);
  const tool = useStore(game.store, (s) => s.tool);
  const hasSource = useStore(game.store, (s) => s.hasSource);
  const canUndo = useStore(game.store, (s) => s.canUndo);
  const canRedo = useStore(game.store, (s) => s.canRedo);
  const building = mode === "build";
  return (
    <div className="rube-panel rube-tray">
      <h2>Parts</h2>
      {game.tray.map((id: PartId, i) => {
        const active = tool?.part === id;
        const disabled = !building || (id === "source" && hasSource);
        return (
          <div key={id}>
            <button
              className={`rube-item${active ? " active" : ""}`}
              style={{ width: "100%" }}
              disabled={disabled}
              data-testid={`tray-${id}`}
              title={id === "source" && hasSource ? "One Marble Source per machine" : `Place a ${partDef(id).name}`}
              onClick={() => game.selectTool(active ? null : id)}
            >
              {ICONS[id]}
              <span className="name">{partDef(id).name}</span>
              <span className="key">{i + 1}</span>
            </button>
            {active && tool?.part === "ramp" && (
              <div className="rube-options">
                {[1, 2, 3, 4].map((n) => (
                  <button key={n} className={`rube-btn small${tool.config["length"] === n ? " on" : ""}`} onClick={() => game.setToolConfig("length", n)}>
                    {n}
                  </button>
                ))}
                <button className={`rube-btn small${tool.config["flip"] === 1 ? " on" : ""}`} onClick={() => game.flip()} title="Mirror (F)">
                  flip
                </button>
              </div>
            )}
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
        Click to place · drag to move
        <br />
        Right-click deletes
        <br />
        <kbd>R</kbd> rotate · <kbd>F</kbd> flip
        <br />
        <kbd>[</kbd> <kbd>]</kbd> ramp length
        <br />
        <kbd>Ctrl+Z</kbd> undo · <kbd>Ctrl+Y</kbd> redo
        <br />
        <kbd>Space</kbd> run / pause · <kbd>.</kbd> step
      </div>
    </div>
  );
}

function hint(s: ReturnType<GameController["store"]["get"]>): { text: string; bad: boolean } {
  if (s.problem) return { text: s.problem, bad: true };
  if (s.mode === "run") return { text: s.loading ? "Loading the workshop…" : "Esc returns to build mode.", bad: false };
  if (!s.hasSource) return { text: "Start with a Marble Source near the top.", bad: false };
  if (s.partCount < 3) return { text: "Catch the falling marbles with a Ramp, and end them in a Bin.", bad: false };
  return { text: "Press Run to watch it go.", bad: false };
}

function RunBar({ game }: { game: GameController }) {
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
      <span className={`rube-msg${h.bad ? " bad" : ""}`}>{h.text}</span>
    </div>
  );
}

export function Overlay({ game }: { game: GameController }) {
  return (
    <div className="rube-overlay">
      <Hud game={game} />
      <Tray game={game} />
      <RunBar game={game} />
    </div>
  );
}
