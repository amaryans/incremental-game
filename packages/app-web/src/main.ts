import { TICKS_PER_SECOND } from "@rube/core";

// Placeholder page until milestone 2 adds the renderer and build mode.
const app = document.querySelector<HTMLDivElement>("#app");
if (app) {
  app.innerHTML = `
    <div class="plate">
      <h1>Rube</h1>
      <p>The workshop is under construction.</p>
      <p class="accent">Core loaded: simulation runs at ${TICKS_PER_SECOND} Hz.</p>
    </div>`;
}
