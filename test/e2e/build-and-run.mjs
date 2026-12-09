// Browser smoke test. Milestone 2: build a Source -> Ramp -> Bin machine with
// the mouse and keyboard, run it, and watch coins tick up. Milestone 3: the
// parts are paid for from the Garage's starting coins, the save survives a
// reload, and the machine code dialog exports the machine.
// Run with `npm run e2e` after `npm run build`. Screenshots go to test/e2e/out/.
import { existsSync, mkdirSync } from "node:fs";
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
  const coins = () => page.evaluate(() => window.rube.game.state.coins);

  if (existsSync(`${root}dist/viewer.html`)) fail("the dev machine viewer was shipped in the production build");
  if ((await coins()) !== 30) fail(`a new Garage should start with 30 coins, not ${await coins()}`);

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
  if ((await coins()) !== 15) fail(`the Ramp (5) and Bin (10) should leave 15 coins, not ${await coins()}`);
  await page.screenshot({ path: `${out}built.png` });

  await page.getByTestId("run").click();
  await page.waitForFunction(() => window.rube.game.state.runCoins >= 3, null, { timeout: 15_000 });
  const seconds = (Date.now() - started) / 1000;
  const shown = await page.getByTestId("coins").textContent();
  await page.screenshot({ path: `${out}running.png` });
  console.log(`Built and earned coins (now ${shown}) in ${seconds.toFixed(1)} s of scripted play.`);
  if (seconds > 30) fail("took longer than 30 seconds");

  // Back to build mode; the machine code dialog shows this machine's code.
  await page.getByTestId("run").click();
  await page.getByTestId("codes").click();
  const code = await page.getByTestId("export-code").inputValue();
  if (!code.startsWith("RUBE1:") || code !== (await page.evaluate(() => window.rube.game.exportCode()))) fail(`bad machine code: ${code}`);
  await page.getByRole("button", { name: "Close" }).click();

  // Saves survive a reload.
  const before = { coins: await coins(), parts: await parts() };
  await page.evaluate(() => window.rube.saveNow());
  await page.reload();
  await page.waitForFunction(() => "rube" in window, null, { timeout: 30_000 });
  const after = { coins: await coins(), parts: await parts() };
  console.log(`After a reload: ${after.parts}, ${after.coins} coins.`);
  if (JSON.stringify(after) !== JSON.stringify(before)) fail(`save did not survive a reload: ${JSON.stringify(before)} became ${JSON.stringify(after)}`);
  await page.screenshot({ path: `${out}reloaded.png` });
  if (errors.length) fail(`page errors:\n${errors.join("\n")}`);
} catch (e) {
  fail(e instanceof Error ? e.stack ?? e.message : String(e));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
process.exitCode = failed ? 1 : 0;
