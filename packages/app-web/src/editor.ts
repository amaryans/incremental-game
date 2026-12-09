// Dev-only level editor page (/editor.html under `npm run dev`): the game's own
// controller in its design sandbox, the real renderer, and the level editor's
// panel. Saves go to the dev server (tools/level-editor/src/vite-plugin.ts),
// which writes data/challenges/<id>.json. Not in the production build.
import { createElement } from "react";
import { RapierBackend } from "@rube/core";
import type { PlacedPart } from "@rube/core";
import { MachineRenderer } from "@rube/render";
import { GameController, INSETS, mountOverlay } from "@rube/ui";
import { EDITOR_CSS, EditorPanel, createEditorStore, watchPlaytests } from "@rube/level-editor";

async function save(id: string, text: string, solution?: PlacedPart[]): Promise<string> {
  const res = await fetch("/__rube/challenges", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, text, solution }) });
  const out = (await res.json()) as { message: string };
  return out.message;
}

async function start(): Promise<void> {
  const stage = document.querySelector<HTMLDivElement>("#stage");
  const ui = document.querySelector<HTMLDivElement>("#ui");
  if (!stage || !ui) throw new Error("editor.html is missing #stage or #ui");
  const style = document.createElement("style");
  style.textContent = `${EDITOR_CSS}\n.le-design .rube-bar { right: 340px; }`;
  document.head.appendChild(style);

  const game = new GameController({ makeBackend: () => new RapierBackend(), screen: "design" });
  const renderer = await MachineRenderer.create(stage, { manifestUrl: new URL("manifest.json", document.baseURI).href });
  renderer.setInsets({ ...INSETS, right: 340, top: 12 });
  game.attach(renderer);
  const editor = createEditorStore();
  watchPlaytests(game, editor);
  // Playtests show the challenge HUD across the top; the sandbox doesn't.
  let screen = "";
  const fit = () => {
    if (game.state.screen === screen) return;
    screen = game.state.screen;
    const design = screen === "design";
    document.body.classList.toggle("le-design", design);
    renderer.setInsets({ ...INSETS, right: design ? 340 : 0, top: design ? 12 : INSETS.top });
  };
  game.store.subscribe(fit);
  fit();
  mountOverlay(ui, game, { designPanel: createElement(EditorPanel, { game, store: editor, save }) });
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
    const t = e.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
    if (e.repeat && e.key !== ".") return;
    if (game.key(e.key, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })) e.preventDefault();
  });
  ui.addEventListener("click", (e) => {
    const t = e.target;
    if (t instanceof HTMLButtonElement) t.blur();
  });

  let last = performance.now();
  const frame = (now: number) => {
    game.frame((now - last) / 1000);
    last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  (window as unknown as { rube: unknown }).rube = { game, renderer, editor };
}

start().catch((e: unknown) => {
  console.error(e);
  const boot = document.querySelector("#boot");
  if (boot) boot.textContent = `The level editor failed to start: ${e instanceof Error ? e.message : String(e)}`;
});
