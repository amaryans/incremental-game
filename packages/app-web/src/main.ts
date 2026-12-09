// Browser entry: wires the core (Sim, editor, economy), the Pixi renderer, the
// React overlay, Howler sounds and the IndexedDB save together. Input is
// translated to grid cells here and sent to the GameController; the renderer
// only reads.
import { RapierBackend, readSave, writeSave } from "@rube/core";
import type { SaveData } from "@rube/core";
import { MachineRenderer } from "@rube/render";
import { GameController, INSETS, createHowlerAudio, mountOverlay } from "@rube/ui";
import { openIdbStore, throttledSaver } from "./save-store.js";

/** Reads the save; a damaged or unreadable one is kept aside and the game starts fresh. */
async function loadSave(store: ReturnType<typeof openIdbStore>): Promise<SaveData> {
  try {
    const json = await store.load();
    return readSave(json === null ? null : JSON.parse(json));
  } catch (e) {
    console.error("Could not read the save; starting fresh.", e);
    return readSave(null);
  }
}

async function start(): Promise<void> {
  const stage = document.querySelector<HTMLDivElement>("#stage");
  const ui = document.querySelector<HTMLDivElement>("#ui");
  if (!stage || !ui) throw new Error("index.html is missing #stage or #ui");

  const store = openIdbStore();
  const save = await loadSave(store);
  const game = new GameController({ save, makeBackend: () => new RapierBackend(), audio: createHowlerAudio(save.settings.volume), screen: "title" });
  const saver = throttledSaver(() => store.save(writeSave({ ...game.toSave(), lastSeenAt: Date.now() })));
  game.store.subscribe(() => saver.request());
  // Write right away when the tab hides or closes, so a reload never loses progress.
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && void saver.flush());
  window.addEventListener("pagehide", () => void saver.flush());
  const renderer = await MachineRenderer.create(stage, { manifestUrl: new URL("manifest.json", document.baseURI).href });
  renderer.setInsets(INSETS);
  game.attach(renderer);
  mountOverlay(ui, game, {
    onReset: () => {
      game.resetProgress();
      void saver.flush();
    },
  });
  // The overlay root covers the screen but lets pointer events through to the canvas.
  ui.style.pointerEvents = "none";
  document.querySelector("#boot")?.remove();

  const canvas = renderer.canvas;
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointermove", (e) => game.hoverAt(renderer.toGrid(e.clientX, e.clientY)));
  canvas.addEventListener("pointerleave", () => game.hoverAt(null));
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.button !== 2) return;
    canvas.setPointerCapture(e.pointerId);
    game.press(renderer.toGrid(e.clientX, e.clientY), e.button);
  });
  canvas.addEventListener("pointerup", (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    game.release(renderer.toGrid(e.clientX, e.clientY));
  });
  window.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.repeat && e.key !== ".") return;
    if (game.key(e.key, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })) e.preventDefault();
  });
  // Buttons keep focus after a click; drop it so Space doesn't also "click" them.
  ui.addEventListener("click", () => (document.activeElement as HTMLElement | null)?.blur?.());

  let last = performance.now();
  const frame = (now: number) => {
    game.frame((now - last) / 1000);
    last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // Handy for debugging and the browser smoke test.
  (window as unknown as { rube: unknown }).rube = { game, renderer, saveNow: () => saver.flush(), clearSave: () => store.clear() };
}

start().catch((e: unknown) => {
  console.error(e);
  const boot = document.querySelector("#boot");
  if (boot) boot.textContent = `The workshop failed to start: ${e instanceof Error ? e.message : String(e)}`;
});
