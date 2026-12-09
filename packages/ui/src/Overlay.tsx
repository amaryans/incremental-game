// React overlay: title screen, HUD, part tray, run controls, machine codes,
// challenges and the completion screen. Sends commands to the GameController;
// reads its store. The canvas underneath belongs to the renderer.
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { PART_DEFS, SIM_CONFIG, comboMultiplier, comboRule, partDef, partScoring, payoutLabel } from "@rube/core";
import type { PartId, PartTally, Tier } from "@rube/core";
import { SPEEDS } from "./controller/GameController.js";
import type { GameController } from "./controller/GameController.js";
import { useStore } from "./store.js";
import { ICONS } from "./icons.js";
import { ChallengeHud, ChallengeList, ResultDialog, SettingsDialog, TitleScreen } from "./screens.js";

const fmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
/** Whole coins in hand (combo payouts can leave fractions, which still count toward the next coin). */
const coinsText = (n: number) => fmt.format(Math.floor(n + 1e-9));

/** Coin amounts in the breakdown: whole coins bare, combo quarters to one or two places. */
const fmt2 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const multText = (combo: number) => `×${fmt2.format(comboMultiplier(combo, SIM_CONFIG.combo))}`;

function Coin() {
  return <span className="rube-coin" />;
}

function Hud({ game, openSettings }: { game: GameController; openSettings: () => void }) {
  const s = useStore(game.store, (s) => s);
  const seconds = (s.tick / 60).toFixed(1);
  const pct = Math.min(100, (s.delivered / s.goal) * 100);
  return (
    <div className="rube-panel rube-hud">
      <button className="rube-btn small" data-testid="menu" onClick={() => game.showTitle()} title="Title screen">
        ☰
      </button>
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
          {s.runCombo >= 2 && (
            <span className="rube-stat rube-combo" title="Longest chain of payouts one marble made this run, and the multiplier its last payout got">
              best combo {s.runCombo} · {multText(s.runCombo)}
            </span>
          )}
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
      <button className="rube-btn small" data-testid="challenges" onClick={() => game.showChallenges()} title="Puzzle challenges">
        Challenges · {s.blueprints} bp
      </button>
      <button className="rube-btn small" onClick={() => game.toggleSound()} title="Sound on or off" data-testid="sound">
        {s.sound ? "♪ on" : "♪ off"}
      </button>
      <button className="rube-btn small" onClick={openSettings} title="Settings" data-testid="settings-btn">
        ⚙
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
  const tray = useStore(game.store, (s) => s.tray);
  const left = useStore(game.store, (s) => s.trayLeft);
  const screen = useStore(game.store, (s) => s.screen);
  const showHelp = useStore(game.store, (s) => s.settings.showHelp);
  const building = mode === "build";
  const bench = screen === "bench";
  const runTally = useStore(game.store, (s) => s.runTally);
  const [hover, setHover] = useState<PartId | null>(null);
  // Challenges always run at tier 1, so show tier 1 payouts there.
  const tierOf = (id: PartId): Tier => (bench ? (tiers[id] ?? 1) : 1);
  const focus = hover ?? (building ? (tool?.part ?? null) : null);
  return (
    <div className="rube-panel rube-tray">
      <h2>Parts</h2>
      {tray.map((id: PartId, i) => {
        const active = tool?.part === id;
        const cost = costs[id] ?? 0;
        const tier = tiers[id] ?? 1;
        const tierPrice = tierPrices[id] ?? null;
        const count = left ? (left[id] ?? 0) : null;
        const disabled = !building || (id === "source" && hasSource) || count === 0;
        const price = count !== null ? `${count} left` : cost === 0 ? "free" : `${cost} coins`;
        return (
          <div key={id} onMouseEnter={() => setHover(id)} onMouseLeave={() => setHover((h) => (h === id ? null : h))}>
            <div className="rube-row">
              <button
                className={`rube-item${active ? " active" : ""}${bench && cost > coins ? " poor" : ""}`}
                disabled={disabled}
                data-testid={`tray-${id}`}
                title={id === "source" && hasSource ? "One Marble Source per machine" : `Place a ${partDef(id).name} (${price})`}
                onClick={() => game.selectTool(active ? null : id)}
              >
                {ICONS[id]}
                <span className="label">
                  <span className="name">{partDef(id).name}</span>
                  <span className="cost">{price}</span>
                  <span className={`pays${partScoring(id).per ? "" : " none"}`} data-testid={`pays-${id}`}>
                    {payoutLabel(id, tierOf(id))}
                  </span>
                </span>
                <span className="key">{i + 1}</span>
              </button>
              {bench && (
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
              )}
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
      {focus ? (
        <PartInfo id={focus} tier={tierOf(focus)} showTier={bench} />
      ) : (
        <>
          {mode === "run" || runTally.length > 0 ? <RunTally tally={runTally} live={mode === "run"} /> : <ScoreGuide />}
        </>
      )}
      {screen === "challenge" && (
        <p className="rube-help-note">Challenges run at tier 1 and parts are free; only the tray limits you. Bolted parts are fixed.</p>
      )}
      {showHelp && <div className="rube-help">
        Click places · drag moves · right-click deletes (full refund)
        <br />
        <kbd>R</kbd> rotate · <kbd>F</kbd> flip · <kbd>P</kbd> pattern · <kbd>[</kbd> <kbd>]</kbd> length
        <br />
        <kbd>Ctrl+Z</kbd> undo · <kbd>Ctrl+Y</kbd> redo · <kbd>Space</kbd> run · <kbd>.</kbd> step
      </div>}
    </div>
  );
}

/** What one part pays, per tier, and what it does for the score. */
function PartInfo({ id, tier, showTier }: { id: PartId; tier: Tier; showTier: boolean }) {
  const s = partScoring(id);
  return (
    <div className="rube-info" data-testid="part-info">
      <h3>{partDef(id).name}</h3>
      {s.payouts && s.per ? (
        <p className="rube-info-pay">
          Pays <b>+{s.payouts[tier - 1]}</b> per {s.per}
          {showTier && (
            <span className="rube-info-tiers">
              {" "}
              (tiers{" "}
              {s.payouts.map((v, i) => (
                <span key={i} className={i + 1 === tier ? "on" : ""}>
                  {i > 0 ? " / " : ""}
                  {v}
                </span>
              ))}
              )
            </span>
          )}
          , × marble value × combo.
        </p>
      ) : (
        <p className="rube-info-pay none">Pays no coins.</p>
      )}
      <p>{s.about}</p>
    </div>
  );
}

/** The payout rule in a few lines, with the numbers from data. Lists every part, fixed ones included. */
function ScoreGuide() {
  const rule = comboRule();
  const names = (pays: boolean) =>
    [...PART_DEFS.keys()]
      .filter((id) => id !== "source" && (partScoring(id).per !== null) === pays)
      .map((id) => partDef(id).name)
      .join(", ");
  const paying = names(true);
  const steering = names(false);
  return (
    <div className="rube-info" data-testid="score-guide">
      <h3>How coins work</h3>
      <p className="rube-formula">payout × marble value × combo</p>
      {paying && (
        <p>
          <b>Pay:</b> {paying}.
        </p>
      )}
      {steering && (
        <p>
          <b>No coins:</b> {steering}. They steer marbles to the parts that pay.
        </p>
      )}
      <p>
        <b>Combo:</b> each payout one marble makes within {fmt2.format(rule.windowSeconds)} s of its last adds ×{fmt2.format(rule.stepBonus)}, up to ×
        {fmt2.format(rule.maxMultiplier)}. A Bin ends the marble, so put it last.
      </p>
    </div>
  );
}

/** Where this run's (or the last run's) coins came from. */
function RunTally({ tally, live }: { tally: PartTally[]; live: boolean }) {
  let base = 0;
  let bonus = 0;
  for (const t of tally) {
    base += t.base;
    bonus += t.bonus;
  }
  return (
    <div className="rube-info" data-testid="run-tally">
      <h3>{live ? "This run" : "Last run"}</h3>
      {tally.length === 0 ? (
        <p>No payouts yet.</p>
      ) : (
        <table className="rube-tally">
          <tbody>
            {tally.map((t) => (
              <tr key={t.part}>
                <td>{partDef(t.part).name}</td>
                <td className="num" title={`${t.payouts} payouts`}>
                  {fmt.format(t.payouts)}×
                </td>
                <td className="num">+{fmt2.format(t.base)}</td>
                <td className="num bonus">{t.bonus > 0 ? `+${fmt2.format(t.bonus)}` : ""}</td>
              </tr>
            ))}
            <tr className="total">
              <td colSpan={2}>Total</td>
              <td className="num">+{fmt2.format(base)}</td>
              <td className="num bonus">{bonus > 0 ? `+${fmt2.format(bonus)}` : ""}</td>
            </tr>
          </tbody>
        </table>
      )}
      <p className="rube-dim-note">
        Coins = payout × marble value × combo.{bonus > 0 ? " Green is the extra from combos." : ""}
      </p>
    </div>
  );
}

function hint(s: ReturnType<GameController["store"]["get"]>): { text: string; bad: boolean } {
  if (s.problem) return { text: s.problem, bad: true };
  if (s.notice) return { text: s.notice, bad: false };
  if (s.screen === "challenge" && s.challenge) {
    if (s.mode === "run") return { text: s.loading ? "Loading…" : s.challenge.met ? "Target met! The run finishes the window for your Output score." : "Esc returns to build mode.", bad: false };
    return { text: s.challenge.note ?? s.challenge.goal, bad: false };
  }
  if (s.screen === "design") return { text: s.mode === "run" ? "Sandbox run: nothing is scored." : "Level editor: place the fixed layout, then playtest.", bad: false };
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
  const challenge = s.screen === "challenge";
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
      {challenge ? (
        <>
          <button className="rube-btn" disabled={!run || s.loading || s.result !== null} onClick={() => game.skipToResult()} data-testid="skip" title="Play the rest of the window instantly">
            Skip to result
          </button>
          <button className="rube-btn" disabled={run || s.partCount <= s.fixedCount} onClick={() => game.clearChallenge()} title="Take back every part you placed (undoable)">
            Clear
          </button>
        </>
      ) : s.screen === "bench" ? (
        <>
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
        </>
      ) : null}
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
            <b>{s.bestCombo}</b> step best combo ({multText(s.bestCombo)})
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

export interface OverlayOptions {
  /** Extra UI for the design screen (the dev level editor's panel). */
  designPanel?: ReactNode;
  /** Wipes the stored save; the settings dialog offers it when given. */
  onReset?: () => void;
}

export function Overlay({ game, options = {} }: { game: GameController; options?: OverlayOptions }) {
  const [codes, setCodes] = useState(false);
  const [settings, setSettings] = useState(false);
  const screen = useStore(game.store, (s) => s.screen);
  const openSettings = () => setSettings(true);
  return (
    <div className="rube-overlay">
      {screen === "challenge" ? <ChallengeHud game={game} openSettings={openSettings} /> : screen === "design" ? null : <Hud game={game} openSettings={openSettings} />}
      {screen !== "title" && <Tray game={game} />}
      {screen !== "title" && <RunBar game={game} openCodes={() => setCodes(true)} />}
      {screen === "design" && options.designPanel}
      {screen === "title" && <TitleScreen game={game} openSettings={openSettings} />}
      {screen === "challenges" && <ChallengeList game={game} />}
      {screen === "challenge" && <ResultDialog game={game} />}
      {codes && screen === "bench" && <CodeDialog game={game} onClose={() => setCodes(false)} />}
      <Completion game={game} />
      {settings && (
        <SettingsDialog
          game={game}
          onClose={() => setSettings(false)}
          {...(options.onReset ? { onReset: () => { setSettings(false); options.onReset?.(); } } : {})}
        />
      )}
    </div>
  );
}
