// @rube/ui: React overlay (tray, HUD, run controls) and the input controller
// that sends player commands into core.
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { Overlay } from "./Overlay.js";
import type { OverlayOptions } from "./Overlay.js";
import type { GameController } from "./controller/GameController.js";
import { injectStyles } from "./styles.js";

export { GameController, defaultTool, SPEEDS } from "./controller/GameController.js";
export type { GameState, GameView, GameOptions, GameAudio, Tool, Speed, Mods, Screen, ChallengeView, ResultView } from "./controller/GameController.js";
export { STEAM_WISHLIST_URL, ScoreHistogram, Stars } from "./screens.js";
export type { OverlayOptions };
export { createHowlerAudio, clinkWav, comboRate } from "./audio.js";
export { ICONS } from "./icons.js";
export { createStore, useStore } from "./store.js";
export type { Store } from "./store.js";
export { INSETS, OVERLAY_CSS, injectStyles } from "./styles.js";
export { Overlay };

/** Mounts the overlay into `el` (which should sit above the canvas). Returns an unmount function. */
export function mountOverlay(el: HTMLElement, game: GameController, options: OverlayOptions = {}): () => void {
  injectStyles(el.ownerDocument);
  const root = createRoot(el);
  root.render(createElement(Overlay, { game, options }));
  return () => root.unmount();
}
