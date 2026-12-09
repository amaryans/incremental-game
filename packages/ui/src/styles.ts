// Overlay styles: parchment and brass-plate panels in the spec palette.
// Never the dark-blue dashboard look.
export const INSETS = { left: 252, top: 64, right: 0, bottom: 76 } as const;

export const OVERLAY_CSS = `
.rube-overlay { position: absolute; inset: 0; pointer-events: none; font-family: Georgia, "Times New Roman", serif; color: #2B2622; user-select: none; }
.rube-panel { pointer-events: auto; background: #E8DCC2; border: 3px solid #B08D57; border-radius: 8px;
  box-shadow: 0 0 0 2px #B87333, 0 6px 18px rgba(0,0,0,0.45); }
.rube-hud { position: absolute; top: 10px; left: 10px; right: 10px; height: 40px; display: flex; align-items: center; gap: 18px; padding: 0 14px; }
.rube-title { font-weight: bold; letter-spacing: 0.08em; color: #B87333; font-size: 20px; }
.rube-coins { display: flex; align-items: center; gap: 6px; font-weight: bold; font-size: 20px; }
.rube-coin { width: 18px; height: 18px; border-radius: 50%; background: #F2C14E; border: 2px solid #2B2622; box-sizing: border-box; }
.rube-stat { font-size: 14px; opacity: 0.85; }
.rube-mode { margin-left: auto; font-size: 13px; text-transform: uppercase; letter-spacing: 0.12em; padding: 3px 10px; border-radius: 4px;
  background: #2B2622; color: #E8DCC2; }
.rube-mode.run { background: #4F8A7B; }
.rube-tray { position: absolute; top: 64px; left: 10px; width: 236px; bottom: 86px; padding: 10px; display: flex; flex-direction: column; gap: 5px; overflow-y: auto; overflow-x: hidden; box-sizing: border-box; }
.rube-tray h2 { margin: 0 0 2px; font-size: 15px; color: #B87333; letter-spacing: 0.1em; text-transform: uppercase; }
.rube-item { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 4px 8px; border-radius: 6px; border: 2px solid transparent; background: rgba(176,141,87,0.18); cursor: pointer; text-align: left; font: inherit; color: inherit; }
.rube-item:hover { border-color: #B08D57; }
.rube-item.active { border-color: #4F8A7B; background: rgba(79,138,123,0.22); }
.rube-item:disabled { opacity: 0.45; cursor: default; }
.rube-item .label { display: flex; flex-direction: column; line-height: 1.15; }
.rube-item .name { font-weight: bold; font-size: 14px; }
.rube-item .cost { font-size: 12px; color: #6b5a3a; }
.rube-item.poor .cost { color: #C0392B; }
.rube-row { display: flex; gap: 4px; align-items: stretch; }
.rube-tier { pointer-events: auto; width: 46px; flex: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
  font: inherit; font-size: 11px; color: #2B2622; background: rgba(176,141,87,0.18); border: 2px solid transparent; border-radius: 6px; cursor: pointer; padding: 2px; }
.rube-tier:hover:not(:disabled) { border-color: #B08D57; }
.rube-tier:disabled { opacity: 0.55; cursor: default; }
.rube-tier .pips { color: #B87333; letter-spacing: 1px; }
.rube-item .key { margin-left: auto; font-size: 12px; border: 1px solid #2B2622; border-radius: 3px; padding: 0 5px; opacity: 0.7; }
.rube-icon { width: 34px; height: 34px; flex: none; }
.rube-options { display: flex; flex-wrap: wrap; gap: 4px; padding: 2px 0 4px; }
.rube-btn { pointer-events: auto; font: inherit; font-size: 14px; color: #2B2622; background: linear-gradient(#C9A86E, #B08D57); border: 2px solid #2B2622;
  border-radius: 5px; padding: 4px 10px; cursor: pointer; box-shadow: inset 0 1px 0 rgba(255,255,255,0.35); }
.rube-btn:hover:not(:disabled) { background: linear-gradient(#D6B77E, #B87333); }
.rube-btn:disabled { opacity: 0.4; cursor: default; }
.rube-btn.on { background: #4F8A7B; color: #E8DCC2; }
.rube-btn.small { font-size: 12px; padding: 2px 7px; }
.rube-btn.big { font-size: 18px; font-weight: bold; padding: 6px 20px; }
.rube-help { font-size: 11px; line-height: 1.6; margin-top: auto; opacity: 0.8; }
.rube-help kbd { font-family: inherit; border: 1px solid #2B2622; border-radius: 3px; padding: 0 4px; background: rgba(255,255,255,0.35); }
.rube-bar { position: absolute; bottom: 10px; left: 252px; right: 10px; height: 52px; display: flex; align-items: center; gap: 10px; padding: 0 12px; }
.rube-sep { width: 2px; align-self: stretch; margin: 8px 4px; background: #B08D57; }
.rube-msg { margin-left: 8px; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rube-msg.bad { color: #C0392B; font-weight: bold; }
.rube-combo { color: #4F8A7B; font-weight: bold; }
.rube-goal { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.rube-goal-label { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #B87333; }
.rube-goal-bar { width: 120px; height: 10px; border: 2px solid #2B2622; border-radius: 6px; background: rgba(43,38,34,0.2); overflow: hidden; }
.rube-goal-fill { display: block; height: 100%; background: #F2C14E; }
.rube-hud .rube-mode { margin-left: 0; }
.rube-modal { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(43,38,34,0.55); pointer-events: auto; z-index: 10; }
.rube-dialog { width: min(520px, 90vw); padding: 18px 22px; display: flex; flex-direction: column; gap: 8px; }
.rube-dialog h2 { margin: 0; color: #B87333; letter-spacing: 0.06em; }
.rube-dialog p { margin: 0; font-size: 14px; line-height: 1.4; }
.rube-dialog textarea { font-family: "Courier New", monospace; font-size: 12px; background: #F4ECD8; color: #2B2622; border: 2px solid #B08D57; border-radius: 4px; padding: 6px; resize: vertical; word-break: break-all; }
.rube-error { color: #C0392B; font-weight: bold; }
.rube-complete { text-align: center; align-items: center; border-color: #F2C14E; }
.rube-complete h2 { font-size: 26px; }
.rube-complete ul { list-style: none; padding: 0; margin: 4px 0; display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; font-size: 15px; }
.rube-note { font-style: italic; opacity: 0.8; }
.rube-stars { color: #B08D57; letter-spacing: 1px; font-size: 16px; white-space: nowrap; }
.rube-stars .on { color: #F2C14E; text-shadow: 0 0 1px #2B2622, 0 0 1px #2B2622; }
.rube-stars .off { opacity: 0.45; }
.rube-stars.big { font-size: 40px; letter-spacing: 6px; }
.rube-title-screen { background: radial-gradient(ellipse at center, rgba(43,38,34,0.55), rgba(43,38,34,0.9)); }
.rube-title-card { width: min(560px, 92vw); align-items: center; text-align: center; padding: 26px 30px; gap: 12px; }
.rube-title-card h1 { margin: 0; font-size: 72px; letter-spacing: 0.2em; color: #B87333; text-shadow: 2px 2px 0 #2B2622, 4px 4px 0 #B08D57; }
.rube-tagline { font-size: 16px !important; font-style: italic; }
.rube-menu { display: flex; flex-direction: column; gap: 10px; width: 100%; max-width: 340px; margin: 6px 0; }
.rube-menu .rube-btn { text-align: center; }
.rube-steam { text-decoration: none; display: block; background: linear-gradient(#5F9C8C, #4F8A7B); color: #E8DCC2; }
.rube-steam:hover { background: linear-gradient(#6FAE9D, #4F8A7B) !important; }
.rube-dim { opacity: 0.7; font-weight: normal; font-size: 14px; }
.rube-setting { display: flex; align-items: center; justify-content: space-between; gap: 16px; font-size: 14px; padding: 4px 0; border-bottom: 1px solid rgba(176,141,87,0.4); }
.rube-setting input[type=range] { width: 180px; accent-color: #B87333; }
.rube-setting input[type=checkbox] { width: 18px; height: 18px; accent-color: #4F8A7B; }
.rube-danger { background: linear-gradient(#D25A4C, #C0392B) !important; color: #E8DCC2 !important; }
.rube-challenges { width: min(760px, 94vw); max-height: 90vh; overflow-y: auto; }
.rube-row-between { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.rube-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 8px; margin: 6px 0; }
.rube-card { display: flex; align-items: center; gap: 10px; padding: 8px 10px; text-align: left; font: inherit; color: inherit; cursor: pointer;
  background: rgba(176,141,87,0.16); border: 2px solid #B08D57; border-radius: 6px; }
.rube-card:hover { background: rgba(176,141,87,0.32); }
.rube-card.solved { border-color: #4F8A7B; }
.rube-card-num { font-size: 26px; font-weight: bold; color: #B87333; width: 26px; text-align: center; }
.rube-card-body { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.rube-card-title { font-weight: bold; font-size: 15px; }
.rube-card-goal { font-size: 12px; opacity: 0.85; }
.rube-card-tray { display: flex; gap: 2px; }
.rube-card-tray .rube-icon { width: 22px; height: 22px; }
.rube-goal-text { font-style: italic; }
.rube-goal-fill.met { background: #4F8A7B; }
.rube-result { width: min(640px, 94vw); align-items: center; text-align: center; }
.rube-result.met { border-color: #F2C14E; }
.rube-result-lines { list-style: none; padding: 0; margin: 2px 0; font-size: 14px; text-align: left; display: flex; flex-direction: column; gap: 3px; }
.rube-result-lines .ok { color: #4F8A7B; font-weight: bold; }
.rube-result-lines .no { color: #C0392B; font-weight: bold; }
.rube-reward { font-size: 18px !important; font-weight: bold; color: #B87333; }
.rube-histograms { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; }
.rube-histogram { margin: 0; width: 180px; display: flex; flex-direction: column; gap: 2px; font-size: 13px; }
.rube-histogram svg { width: 100%; height: auto; background: rgba(43,38,34,0.08); border-radius: 4px; }
.rube-histogram .bar { fill: #B08D57; }
.rube-histogram .mark { fill: #F2C14E; stroke: #2B2622; stroke-width: 1; }
.rube-histogram .axis { stroke: #2B2622; stroke-width: 1; }
.rube-histogram .you-line { stroke: #C0392B; stroke-width: 1.5; stroke-dasharray: 3 2; }
.rube-histogram .you { font-size: 8px; fill: #2B2622; font-weight: bold; }
.rube-histogram .rube-stat { font-size: 11px; }
.rube-center { justify-content: center; }
.rube-item .pays { font-size: 11px; color: #8a6a1c; font-weight: bold; }
.rube-item .pays.none { color: #6b5a3a; font-weight: normal; font-style: italic; opacity: 0.8; }
.rube-info { font-size: 12px; line-height: 1.35; padding: 6px 8px; border-radius: 6px; background: rgba(176,141,87,0.14); border: 1px solid rgba(176,141,87,0.6); }
.rube-info h3 { margin: 0 0 3px; font-size: 12px; color: #B87333; letter-spacing: 0.08em; text-transform: uppercase; }
.rube-info p { margin: 0 0 3px; }
.rube-info-pay b { color: #8a6a1c; }
.rube-info-pay.none { font-style: italic; }
.rube-info-tiers { opacity: 0.75; }
.rube-info-tiers .on { font-weight: bold; text-decoration: underline; }
.rube-formula { font-weight: bold; text-align: center; padding: 2px 0; border-top: 1px dashed #B08D57; border-bottom: 1px dashed #B08D57; }
.rube-tally { width: 100%; border-collapse: collapse; font-size: 12px; }
.rube-tally td { padding: 1px 2px; }
.rube-tally .num { text-align: right; white-space: nowrap; }
.rube-tally .bonus { color: #4F8A7B; font-weight: bold; }
.rube-tally .total td { border-top: 1px solid #B08D57; font-weight: bold; }
.rube-dim-note { font-size: 11px; opacity: 0.75; font-style: italic; }
.rube-help-note { font-size: 12px; margin: 4px 0; font-style: italic; opacity: 0.85; }
`;

export function injectStyles(doc: Document = document): void {
  if (doc.getElementById("rube-overlay-css")) return;
  const el = doc.createElement("style");
  el.id = "rube-overlay-css";
  el.textContent = OVERLAY_CSS;
  doc.head.appendChild(el);
}
