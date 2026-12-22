// The heads-up display: crosshair, coins, hotbar, prompts, the start card and
// the workbench panel. Parchment and brass, like the 2D game.
import { partDef } from "@rube/core";
import { ICONS, SPEEDS, useStore } from "@rube/ui";
import type { GameController, Store } from "@rube/ui";
import type { StationId } from "./layout.js";

export interface RoomState {
  /** The mouse is steering the camera. */
  active: boolean;
  started: boolean;
  near: StationId | null;
  riding: boolean;
  panel: boolean;
  /** Something the browser wouldn't do (e.g. capture the mouse). */
  warning: string | null;
}

export interface RoomActions {
  enter(): void;
  closePanel(): void;
  startOver(): void;
}

export const HUD_CSS = `
.room { position: absolute; inset: 0; font-size: 15px; user-select: none; -webkit-user-select: none; }
.room .card { background: #e8dcc2; color: #2b2622; border: 3px solid #b08d57; border-radius: 10px; box-shadow: 0 0 0 2px #b87333, 0 8px 30px rgba(0,0,0,.5); }
.room .aim { position: absolute; left: 50%; top: 50%; width: 8px; height: 8px; margin: -6px; border: 2px solid #e8dcc2; border-radius: 50%; box-shadow: 0 0 0 1.5px rgba(43,38,34,.8); }
.room .coins { position: absolute; left: 18px; top: 16px; padding: 7px 16px; }
.room .coins b { font-size: 26px; font-variant-numeric: tabular-nums; }
.room .goal { height: 8px; margin: 5px 0 3px; background: #2b2622; border-radius: 4px; overflow: hidden; width: 190px; }
.room .goal i { display: block; height: 100%; background: #f2c14e; }
.room .run { position: absolute; right: 18px; top: 16px; padding: 7px 16px; text-align: right; }
.room .msg { position: absolute; left: 50%; bottom: 158px; transform: translateX(-50%); padding: 6px 14px; background: rgba(43,38,34,.88); border: 1.5px solid #b08d57; border-radius: 7px; color: #e8dcc2; white-space: nowrap; }
.room .msg.bad { border-color: #c0392b; }
.room .msg.prompt { bottom: 200px; font-size: 17px; }
.room kbd { display: inline-block; min-width: 1.1em; text-align: center; padding: 0 5px; border-radius: 4px; background: #b08d57; color: #2b2622; font: bold 13px Georgia, serif; line-height: 20px; text-shadow: none; }
.room .bar { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); text-align: center; }
.room .slots { display: flex; gap: 6px; padding: 8px; }
.room .slot { width: 74px; padding: 4px 2px; border: 2px solid transparent; border-radius: 7px; text-align: center; font-size: 12px; position: relative; }
.room .slot.on { border-color: #4f8a7b; background: rgba(79,138,123,.24); }
.room .slot.poor { opacity: .45; }
.room .slot .n { position: absolute; left: 5px; top: 2px; font-weight: bold; color: #8a5522; }
.room .slot svg { width: 32px; height: 32px; }
.room .keys { margin-top: 7px; color: #e8dcc2; text-shadow: 0 1px 3px #000, 0 0 6px #000; font-size: 13px; white-space: nowrap; }
.room .cover { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(43,38,34,.55); pointer-events: auto; }
.room .dialog { padding: 20px 28px; max-width: 560px; max-height: 88vh; overflow: auto; box-sizing: border-box; }
.room h1 { margin: 0 0 6px; font-size: 25px; color: #8a5522; }
.room .dialog p { margin: 8px 0; line-height: 1.45; }
.room .how { display: grid; grid-template-columns: auto 1fr; gap: 5px 14px; margin: 14px 0; }
.room button { pointer-events: auto; font: inherit; font-weight: bold; color: #2b2622; background: linear-gradient(#c9a86e, #b08d57); border: 2px solid #2b2622; border-radius: 6px; padding: 5px 14px; cursor: pointer; }
.room button:disabled { opacity: .45; cursor: default; }
.room button.quiet { background: none; border-color: #b08d57; font-weight: normal; }
.room table { border-collapse: collapse; width: 100%; margin: 10px 0; }
.room td { padding: 4px 8px 4px 0; border-bottom: 1px solid rgba(176,141,87,.5); }
`;

const PROMPTS: Record<StationId, string> = { lever: "", bench: "Use the workbench", hopper: "Pour your coins into the Grand Contraption" };

export function Hud({ game, room, actions }: { game: GameController; room: Store<RoomState>; actions: RoomActions }) {
  const st = useStore(game.store, (s) => s);
  const r = useStore(room, (s) => s);
  const running = st.mode === "run";
  const coins = Math.floor(st.coins + 1e-9);
  const prompt = r.near === "lever" ? (running ? "Stop the machine" : "Start the machine") : r.near ? PROMPTS[r.near] : null;
  const canFlipTool = st.tool && ["ramp", "splitter", "domino", "seesaw"].includes(st.tool.part);
  return (
    <div className="room">
      <style>{HUD_CSS}</style>
      {r.active && !r.riding && <div className="aim" />}
      <div className="coins card" data-testid="coins">
        <b>{coins.toLocaleString()}</b> coins
        <div className="goal">
          <i style={{ width: `${Math.min(100, (100 * st.delivered) / st.goal)}%` }} />
        </div>
        <small>
          {st.delivered.toLocaleString()} of {st.goal.toLocaleString()} delivered
        </small>
      </div>
      {running && (
        <div className="run card" data-testid="run">
          <b>Running</b> at {st.speed}x
          <br />
          {Math.floor(st.runCoins).toLocaleString()} coins this run, best combo {st.runCombo}
        </div>
      )}
      {r.active && prompt && !r.riding && (
        <div className="msg prompt" data-testid="prompt">
          <kbd>E</kbd> {prompt}
        </div>
      )}
      {r.active && (st.problem ? <div className="msg bad">{st.problem}</div> : st.notice ? <div className="msg">{st.notice}</div> : null)}
      <div className="bar">
        {!running && (
          <div className="slots card">
            {st.tray.map((id, i) => {
              const cost = st.costs[id] ?? 0;
              return (
                <div key={id} data-testid={`slot-${id}`} className={`slot${st.tool?.part === id ? " on" : ""}${cost > coins ? " poor" : ""}`}>
                  <span className="n">{i + 1}</span>
                  {ICONS[id]}
                  <div>{partDef(id).name.replace("Marble ", "")}</div>
                  <div>{cost === 0 ? "free" : cost}</div>
                </div>
              );
            })}
          </div>
        )}
        <div className="keys">
          {r.riding ? (
            <>
              <kbd>V</kbd> back to walking
            </>
          ) : running ? (
            <>
              <kbd>G</kbd> stop &nbsp; <kbd>V</kbd> ride a marble &nbsp; <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> speed {SPEEDS.join("x, ")}x
            </>
          ) : st.tool ? (
            <>
              <kbd>Click</kbd> place &nbsp; {st.tool.part === "ramp" && <><kbd>R</kbd> turn &nbsp; <kbd>Wheel</kbd> length &nbsp; </>}
              {canFlipTool && <><kbd>F</kbd> mirror &nbsp; </>}
              {st.tool.part === "splitter" && <><kbd>P</kbd> pattern &nbsp; </>}
              <kbd>Q</kbd> put away
            </>
          ) : (
            <>
              <kbd>1</kbd> to <kbd>8</kbd> pick a part &nbsp; <kbd>Hold click</kbd> move a part &nbsp; <kbd>Right-click</kbd> remove &nbsp; <kbd>Z</kbd> undo &nbsp; <kbd>G</kbd> start
            </>
          )}
        </div>
      </div>
      {r.panel && <Bench game={game} close={actions.closePanel} />}
      {st.celebrating && !r.panel && (
        <div className="cover">
          <div className="dialog card">
            <h1>The Grand Contraption stirs</h1>
            <p>You met the Garage's delivery goal. That is the end of this test room, but you can keep building.</p>
            <button onClick={() => { game.closeCompletion(); actions.enter(); }}>Keep building</button>
          </div>
        </div>
      )}
      {!r.active && !r.panel && !st.celebrating && <Start started={r.started} warning={r.warning} actions={actions} />}
    </div>
  );
}

function Start({ started, warning, actions }: { started: boolean; warning: string | null; actions: RoomActions }) {
  return (
    <div className="cover">
      <div className="dialog card" data-testid="start">
        <h1>{started ? "Paused" : "Rube: third-person test room"}</h1>
        {!started && <p>Build a machine on the big brass frame by hand, then pull the lever. A Source, a Ramp and a Bin are enough to start earning.</p>}
        <div className="how">
          <span><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></span><span>Walk (<kbd>Shift</kbd> runs, <kbd>Space</kbd> jumps)</span>
          <span><kbd>Mouse</kbd></span><span>Look and aim</span>
          <span><kbd>1</kbd> to <kbd>8</kbd></span><span>Hold a part, then click the frame to place it</span>
          <span><kbd>E</kbd></span><span>Use the lever, the workbench (upgrades) or the hopper</span>
          <span><kbd>G</kbd></span><span>Start or stop the machine from anywhere</span>
          <span><kbd>V</kbd></span><span>Ride along with a marble while it runs</span>
          <span><kbd>Esc</kbd></span><span>Free the mouse</span>
        </div>
        {warning && <p style={{ color: "#c0392b" }}>{warning}</p>}
        <button data-testid="enter" onClick={actions.enter}>{started ? "Carry on" : "Step inside"}</button>{" "}
        {started && <button className="quiet" onClick={actions.startOver}>Start over</button>}
      </div>
    </div>
  );
}

function Bench({ game, close }: { game: GameController; close: () => void }) {
  const st = useStore(game.store, (s) => s);
  const coins = Math.floor(st.coins + 1e-9);
  const building = st.mode === "build";
  return (
    <div className="cover">
      <div className="dialog card" data-testid="bench">
        <h1>Workbench</h1>
        <p>{building ? `You have ${coins.toLocaleString()} coins. An upgrade improves every copy of that part.` : "Stop the machine to buy upgrades."}</p>
        <table>
          <tbody>
            {st.tray.filter((id) => id !== "ramp").map((id) => {
              const price = st.tierPrices[id] ?? null;
              return (
                <tr key={id}>
                  <td>{partDef(id).name}</td>
                  <td>Tier {st.tiers[id] ?? 1}</td>
                  <td style={{ textAlign: "right" }}>
                    <button disabled={!building || price === null || price > coins} onClick={() => game.upgrade(id)}>{price === null ? "Best" : `Upgrade: ${price.toLocaleString()}`}</button>
                  </td>
                </tr>
              );
            })}
            <tr>
              <td>Wider frame</td>
              <td>{st.grid.w} cells</td>
              <td style={{ textAlign: "right" }}>
                <button disabled={!building || st.expandPrice === null || st.expandPrice > coins} onClick={() => game.expandGrid()}>{st.expandPrice === null ? "Widest" : `Add 2 columns: ${st.expandPrice.toLocaleString()}`}</button>
              </td>
            </tr>
          </tbody>
        </table>
        <button data-testid="close-bench" onClick={close}>Back to the room</button>
      </div>
    </div>
  );
}
