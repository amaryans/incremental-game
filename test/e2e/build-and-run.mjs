// Browser smoke test for milestone 2's "Done when": build a Source -> Ramp -> Bin
// machine with the mouse and keyboard, run it, and watch coins tick up.
// Run with `npm run e2e` after `npm run build`. Screenshots go to test/e2e/out/.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { preview } from "vite";

const root = fileURLToPath(new URL("../../packages/app-web/", import.meta.url));
const out = fileURLToPath(new URL("./out/", import.meta.url));
mkdirSync(out, { recursive: true });

const server = await preview({ root, configFile: `${root}vite.config.ts`, preview: { port: 4174, strictPort: true }, logLevel: "warn" });
const browser = await chromium.launch();
let failed = false;
const fail = (msg) => {
  console.error(`FAIL: ${msg}`);
  failed = true;
};
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("http://localhost:4174/");
  await page.waitForFunction(() => "rube" in window, null, { timeout: 30_000 });

  const cell = (x, y) => page.evaluate(([x, y]) => window.rube.renderer.toClient(x + 0.5, y + 0.5), [x, y]);
  const click = async (x, y, button = "left") => {
    const p = await cell(x, y);
    await page.mouse.click(p.x, p.y, { button });
  };
  const parts = () => page.evaluate(() => window.rube.game.machine.parts.map((p) => `${p.part}@${p.x},${p.y}`).join(" "));

  const started = Date.now();
  await page.getByTestId("tray-source").click();
  await click(1, 0);
  await page.keyboard.press("2"); // Ramp tool
  await page.keyboard.press("]"); // length 3
  await click(1, 2);
  await page.getByTestId("tray-bin").click();
  await click(2, 2); // on top of the ramp: refused
  await page.screenshot({ path: `${out}invalid.png` });
  await click(8, 8);
  // Drag the bin into place, under the end of the ramp.
  await page.keyboard.press("Escape");
  const from = await cell(8, 8);
  const to = await cell(5, 4);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  // Place a stray bin, delete it with a right-click, undo, redo.
  await page.keyboard.press("3");
  await click(12, 10);
  await click(12, 10, "right");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+y");
  await page.keyboard.press("Escape");
  const built = await parts();
  if (built !== "source@1,0 ramp@1,2 bin@5,4") fail(`unexpected machine: ${built}`);
  await page.screenshot({ path: `${out}built.png` });

  await page.getByTestId("run").click();
  await page.waitForFunction(() => window.rube.game.state.runCoins >= 3, null, { timeout: 15_000 });
  const seconds = (Date.now() - started) / 1000;
  const coins = await page.getByTestId("coins").textContent();
  await page.screenshot({ path: `${out}running.png` });
  console.log(`Built and earned ${coins} coins in ${seconds.toFixed(1)} s of scripted play.`);
  if (seconds > 30) fail("took longer than 30 seconds");
  if (errors.length) fail(`page errors:\n${errors.join("\n")}`);
} catch (e) {
  fail(e instanceof Error ? e.stack ?? e.message : String(e));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
process.exitCode = failed ? 1 : 0;
