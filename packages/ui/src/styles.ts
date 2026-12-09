// Overlay styles: parchment and brass-plate panels in the spec palette.
// Never the dark-blue dashboard look.
export const INSETS = { left: 212, top: 64, right: 0, bottom: 76 } as const;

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
.rube-tray { position: absolute; top: 64px; left: 10px; width: 186px; bottom: 86px; padding: 10px; display: flex; flex-direction: column; gap: 8px; overflow-y: auto; }
.rube-tray h2 { margin: 0 0 2px; font-size: 15px; color: #B87333; letter-spacing: 0.1em; text-transform: uppercase; }
.rube-item { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 6px; border: 2px solid transparent; background: rgba(176,141,87,0.18); cursor: pointer; text-align: left; font: inherit; color: inherit; }
.rube-item:hover { border-color: #B08D57; }
.rube-item.active { border-color: #4F8A7B; background: rgba(79,138,123,0.22); }
.rube-item:disabled { opacity: 0.45; cursor: default; }
.rube-item .name { font-weight: bold; font-size: 15px; }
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
.rube-help { font-size: 12px; line-height: 1.5; margin-top: auto; opacity: 0.8; }
.rube-help kbd { font-family: inherit; border: 1px solid #2B2622; border-radius: 3px; padding: 0 4px; background: rgba(255,255,255,0.35); }
.rube-bar { position: absolute; bottom: 10px; left: 212px; right: 10px; height: 52px; display: flex; align-items: center; gap: 10px; padding: 0 12px; }
.rube-sep { width: 2px; align-self: stretch; margin: 8px 4px; background: #B08D57; }
.rube-msg { margin-left: 8px; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rube-msg.bad { color: #C0392B; font-weight: bold; }
`;

export function injectStyles(doc: Document = document): void {
  if (doc.getElementById("rube-overlay-css")) return;
  const el = doc.createElement("style");
  el.id = "rube-overlay-css";
  el.textContent = OVERLAY_CSS;
  doc.head.appendChild(el);
}
