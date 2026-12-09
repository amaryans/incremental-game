// The demo's menus: title screen, settings, the challenge list, the challenge
// HUD and the results screen with score histograms. Same parchment-and-brass
// panels as the rest of the overlay.
import { useState } from "react";
import { PLACEHOLDER_SCORES, beatsShare, describeTarget, histogram, partDef } from "@rube/core";
import type { ChallengeDef, Metric, ScoreSource } from "@rube/core";
import type { GameController, ResultView } from "./controller/GameController.js";
import { SPEEDS } from "./controller/GameController.js";
import { ICONS } from "./icons.js";
import { useStore } from "./store.js";

/** Store page link. Placeholder until the Steam app id exists (M6). */
export const STEAM_WISHLIST_URL = "https://store.steampowered.com/search/?term=Rube";

const fmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function Stars({ n, of = 3, big = false }: { n: number; of?: number; big?: boolean }) {
  return (
    <span className={`rube-stars${big ? " big" : ""}`} aria-label={`${n} of ${of} stars`}>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className={i < n ? "on" : "off"}>
          ★
        </span>
      ))}
    </span>
  );
}

export function TitleScreen({ game, openSettings }: { game: GameController; openSettings: () => void }) {
  const s = useStore(game.store, (s) => s);
  const started = s.partCount > 0 || s.earned > 0 || Object.keys(s.records).length > 0;
  const stars = Object.values(s.records).reduce((n, r) => n + r.stars, 0);
  return (
    <div className="rube-modal rube-title-screen">
      <div className="rube-panel rube-dialog rube-title-card" data-testid="title-screen">
        <h1>RUBE</h1>
        <p className="rube-tagline">Build chain-reaction machines that turn one marble into thousands of coins.</p>
        <div className="rube-menu">
          <button className="rube-btn big" data-testid="play" autoFocus onClick={() => game.openBench()}>
            {started ? "Continue in the Garage" : "Enter the Garage"}
          </button>
          <button className="rube-btn big" data-testid="open-challenges" onClick={() => game.showChallenges()}>
            Puzzle challenges <span className="rube-dim">{stars} / 24 ★</span>
          </button>
          <button className="rube-btn" data-testid="open-settings" onClick={openSettings}>
            Settings
          </button>
          <a className="rube-btn rube-steam" data-testid="wishlist" href={STEAM_WISHLIST_URL} target="_blank" rel="noopener noreferrer">
            Wishlist on Steam
          </a>
        </div>
        <p className="rube-note">Free demo: the Garage workshop and its 8 challenges. The full game has five workshops and the Grand Contraption.</p>
      </div>
    </div>
  );
}

export function SettingsDialog({ game, onClose, onReset }: { game: GameController; onClose: () => void; onReset?: () => void }) {
  const settings = useStore(game.store, (s) => s.settings);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="rube-modal" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="rube-panel rube-dialog" data-testid="settings">
        <h2>Settings</h2>
        <label className="rube-setting">
          <span>Sound</span>
          <input type="checkbox" checked={settings.sound} data-testid="setting-sound" onChange={(e) => game.setSettings({ sound: e.target.checked })} />
        </label>
        <label className="rube-setting">
          <span>Volume</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(settings.volume * 100)}
            data-testid="setting-volume"
            onChange={(e) => game.setSettings({ volume: Number(e.target.value) / 100 })}
          />
        </label>
        <div className="rube-setting">
          <span>Runs start at</span>
          <span className="rube-options">
            {SPEEDS.map((sp) => (
              <button key={sp} className={`rube-btn small${settings.defaultSpeed === sp ? " on" : ""}`} onClick={() => game.setSettings({ defaultSpeed: sp })}>
                {sp}x
              </button>
            ))}
          </span>
        </div>
        <label className="rube-setting">
          <span>Show keyboard help</span>
          <input type="checkbox" checked={settings.showHelp} onChange={(e) => game.setSettings({ showHelp: e.target.checked })} />
        </label>
        {onReset && (
          <div className="rube-setting">
            <span>Start over (erases coins, machines, stars and blueprints)</span>
            {confirm ? (
              <span className="rube-options">
                <button
                  className="rube-btn small rube-danger"
                  data-testid="reset-confirm"
                  onClick={() => {
                    setConfirm(false);
                    onReset();
                  }}
                >
                  Erase my progress
                </button>
                <button className="rube-btn small" onClick={() => setConfirm(false)}>
                  Keep it
                </button>
              </span>
            ) : (
              <button className="rube-btn small" data-testid="reset" onClick={() => setConfirm(true)}>
                Start over…
              </button>
            )}
          </div>
        )}
        <div className="rube-options">
          <button className="rube-btn" onClick={onClose} autoFocus>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

function trayText(def: ChallengeDef): string {
  return Object.entries(def.tray)
    .map(([id, n]) => `${n} ${partDef(id).name}${n === 1 ? "" : "s"}`)
    .join(", ");
}

export function ChallengeList({ game }: { game: GameController }) {
  const records = useStore(game.store, (s) => s.records);
  const blueprints = useStore(game.store, (s) => s.blueprints);
  const list = game.challenges;
  const stars = list.reduce((n, c) => n + (records[c.id]?.stars ?? 0), 0);
  return (
    <div className="rube-modal">
      <div className="rube-panel rube-dialog rube-challenges" data-testid="challenge-list">
        <div className="rube-row-between">
          <h2>Garage challenges</h2>
          <span className="rube-stat">
            {stars} / {list.length * 3} ★ · <span data-testid="blueprints">{blueprints}</span> blueprints
          </span>
        </div>
        <p>
          A fixed layout, a few parts, one target. Meet it for a star, then earn two more with a cheaper machine (Parts) and a smaller one (Footprint). Each star
          pays a blueprint.
        </p>
        <div className="rube-cards">
          {list.map((c, i) => {
            const r = records[c.id];
            return (
              <button key={c.id} className={`rube-card${r && r.stars > 0 ? " solved" : ""}`} data-testid={`challenge-${c.id}`} onClick={() => game.startChallenge(c.id)}>
                <span className="rube-card-num">{i + 1}</span>
                <span className="rube-card-body">
                  <span className="rube-card-title">{c.title}</span>
                  <span className="rube-card-goal">{describeTarget(c.target)}</span>
                  <span className="rube-card-stars">
                    ★ Parts ≤ {fmt2.format(c.stars.partsCostMax)} · ★ Footprint ≤ {c.stars.footprintMax} cells
                  </span>
                  <span className="rube-card-tray">
                    {Object.keys(c.tray).map((id) => (
                      <span key={id} title={partDef(id).name}>
                        {ICONS[id]}
                      </span>
                    ))}
                  </span>
                </span>
                <Stars n={r?.stars ?? 0} />
              </button>
            );
          })}
        </div>
        <div className="rube-options">
          <button className="rube-btn" data-testid="back-to-bench" onClick={() => game.openBench()}>
            Back to the Garage
          </button>
          <button className="rube-btn" onClick={() => game.showTitle()}>
            Title screen
          </button>
        </div>
      </div>
    </div>
  );
}

/** The three stars and where the current build stands on each, shown in the tray while building a challenge. */
export function StarGoals({ game }: { game: GameController }) {
  const g = useStore(game.store, (s) => s.starGoals);
  const c = useStore(game.store, (s) => s.challenge);
  if (!g || !c) return null;
  const row = (ok: boolean | null, testid: string, text: string, now: string, title: string) => (
    <li className={ok === null ? "" : ok ? "ok" : "over"} data-testid={testid} title={title}>
      <span className="rube-star-mark">★</span>
      <span className="rube-star-text">{text}</span>
      {now && <span className="rube-star-now">{now}</span>}
    </li>
  );
  return (
    <div className="rube-star-goals" data-testid="star-goals">
      <h2>Stars</h2>
      <ul>
        {row(null, "star-goal-target", c.goal, "", "Meet the target in the run. The other two stars only count on a run that meets it.")}
        {row(
          g.parts <= g.partsMax,
          "star-goal-parts",
          `Parts ≤ ${fmt2.format(g.partsMax)} coins`,
          `now ${fmt2.format(Math.round(g.parts * 100) / 100)}`,
          "What your placed parts would cost on the Bench: each copy of a part costs 15% more than the last. Fixed parts are free.",
        )}
        {row(
          g.footprint <= g.footprintMax,
          "star-goal-footprint",
          `Footprint ≤ ${g.footprintMax} cells`,
          `now ${g.footprint}`,
          "Cells in the smallest box around every part you placed (fixed parts don't count).",
        )}
      </ul>
    </div>
  );
}

export function ChallengeHud({ game, openSettings }: { game: GameController; openSettings: () => void }) {
  const c = useStore(game.store, (s) => s.challenge);
  const mode = useStore(game.store, (s) => s.mode);
  const tick = useStore(game.store, (s) => s.tick);
  const records = useStore(game.store, (s) => s.records);
  if (!c) return null;
  const pct = Math.min(100, (c.value / Math.max(1, c.target)) * 100);
  const left = Math.max(0, (c.windowTicks - tick) / 60);
  const best = records[c.id];
  return (
    <div className="rube-panel rube-hud" data-testid="challenge-hud">
      {c.playtest ? (
        <button className="rube-btn small" onClick={() => game.backToDesign()}>
          ← Editor
        </button>
      ) : (
        <button className="rube-btn small" data-testid="leave-challenge" onClick={() => game.showChallenges()}>
          ← Challenges
        </button>
      )}
      <span className="rube-title">
        {c.playtest ? "Playtest" : `${c.number}.`} {c.title}
      </span>
      <span className="rube-stat rube-goal-text">{c.goal}</span>
      <span className="rube-goal">
        <span className="rube-goal-bar">
          <span className={`rube-goal-fill${c.met ? " met" : ""}`} style={{ width: `${pct}%` }} />
        </span>
        <span className="rube-stat" data-testid="challenge-progress">
          {fmt2.format(Math.floor(c.value * 100) / 100)} / {fmt.format(c.target)}
        </span>
        <span className="rube-stat">{mode === "run" ? `${left.toFixed(1)} s left` : `${c.windowTicks / 60} s run`}</span>
      </span>
      {!c.playtest && <Stars n={best?.stars ?? 0} />}
      <button className="rube-btn small" onClick={openSettings} title="Settings">
        ⚙
      </button>
      <span className={`rube-mode ${mode}`}>{mode === "build" ? "Build mode" : "Running"}</span>
    </div>
  );
}

const METRIC_INFO: Record<Metric, { label: string; better: string; unit: (n: number) => string }> = {
  output: { label: "Output", better: "coins in the window, higher is better", unit: (n) => `${fmt2.format(n)} coins` },
  parts: { label: "Parts", better: "cost of placed parts, lower is better", unit: (n) => `${fmt.format(n)} coins` },
  footprint: { label: "Footprint", better: "cells in the placed parts' bounding box, lower is better", unit: (n) => `${fmt.format(n)} cells` },
};

export function ScoreHistogram({ def, metric, mark, source = PLACEHOLDER_SCORES }: { def: ChallengeDef; metric: Metric; mark: number; source?: ScoreSource }) {
  const values = source.scores(def, metric);
  const bins = 16;
  const h = histogram(values, bins, mark);
  const peak = Math.max(1, ...h.counts);
  const share = beatsShare(values, mark, metric);
  const info = METRIC_INFO[metric];
  const W = 160;
  const H = 54;
  const bw = W / bins;
  const markX = Math.min(W - 1, Math.max(1, ((mark - h.min) / (h.max - h.min)) * W));
  return (
    <figure className="rube-histogram" data-testid={`histogram-${metric}`}>
      <figcaption>
        <b>{info.label}</b> {info.unit(mark)}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + 12}`} role="img" aria-label={`${info.label} histogram`}>
        {h.counts.map((n, i) => {
          const bh = (n / peak) * H;
          return <rect key={i} x={i * bw + 1} y={H - bh} width={bw - 2} height={Math.max(bh, n > 0 ? 1 : 0)} className={i === h.markBin ? "mark" : "bar"} />;
        })}
        <line x1={0} x2={W} y1={H + 0.5} y2={H + 0.5} className="axis" />
        <line x1={markX} x2={markX} y1={2} y2={H} className="you-line" />
        <text x={Math.min(W - 14, Math.max(14, markX))} y={H + 10} textAnchor="middle" className="you">
          ▲ you
        </text>
      </svg>
      <span className="rube-stat">Better than {Math.round(share * 100)}% · {info.better}</span>
    </figure>
  );
}

export function ResultDialog({ game }: { game: GameController }) {
  const r = useStore(game.store, (s) => s.result);
  const c = useStore(game.store, (s) => s.challenge);
  if (!r || !c) return null;
  const def = game.challenges.find((d) => d.id === r.challenge) ?? null;
  return (
    <div className="rube-modal">
      <div className={`rube-panel rube-dialog rube-result${r.met ? " met" : ""}`} data-testid="result">
        <h2>{r.met ? `${c.title}: solved!` : `${c.title}: not yet`}</h2>
        <Stars n={r.stars} big />
        <ResultLines r={r} def={def ?? undefined} />
        {r.blueprints > 0 && (
          <p className="rube-reward" data-testid="reward">
            +{r.blueprints} blueprint{r.blueprints === 1 ? "" : "s"}
          </p>
        )}
        {r.met && def && (
          <>
            <div className="rube-histograms">
              <ScoreHistogram def={def} metric="output" mark={r.output} />
              <ScoreHistogram def={def} metric="parts" mark={r.parts} />
              <ScoreHistogram def={def} metric="footprint" mark={r.footprint} />
            </div>
            <p className="rube-note">Placeholder crowd: real player scores arrive with Steam leaderboards.</p>
          </>
        )}
        <div className="rube-options rube-center">
          <button className="rube-btn" data-testid="retry" onClick={() => game.closeResult()} autoFocus>
            {r.met ? "Improve it" : "Back to building"}
          </button>
          {!c.playtest && (
            <>
              <button className="rube-btn" data-testid="next-challenge" onClick={() => game.nextChallenge()}>
                {c.number < c.count ? "Next challenge" : "All challenges"}
              </button>
              <button className="rube-btn" onClick={() => game.showChallenges()}>
                Challenge list
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ResultLines({ r, def }: { r: ResultView; def: ChallengeDef | undefined }) {
  const tick = (ok: boolean) => <span className={ok ? "ok" : "no"}>{ok ? "✓" : "✗"}</span>;
  const target = def?.target;
  const goal =
    target?.type === "allBinsHit"
      ? `${r.binsHit} of ${r.binsTotal} Bins hit`
      : target?.type === "comboAtLeast"
        ? `Best combo ×${r.maxCombo} (needs ×${target.combo})`
        : `${fmt2.format(r.output)} coins (needs ${target?.type === "coinsInWindow" ? target.coins : "?"})`;
  return (
    <ul className="rube-result-lines">
      <li>
        {tick(r.met)} {goal}
      </li>
      {def && (
        <>
          <li>
            {tick(r.met && r.parts <= def.stars.partsCostMax)} Parts {fmt.format(r.parts)} coins (★ at {def.stars.partsCostMax} or less)
          </li>
          <li>
            {tick(r.met && r.footprint <= def.stars.footprintMax)} Footprint {r.footprint} cells (★ at {def.stars.footprintMax} or less)
          </li>
        </>
      )}
    </ul>
  );
}

export { trayText };
