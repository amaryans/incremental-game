// Browser smoke test. Milestone 2: build a Source -> Ramp -> Bin machine with
// the mouse and keyboard, run it, and watch coins tick up. Milestone 3: the
// parts are paid for from the Garage's starting coins, the save survives a
// reload, and the machine code dialog exports the machine. Milestone 4: the
// production build runs from a plain static folder under a sub-path (as on
// itch.io), opens on the title screen, has settings and the Steam link, and
// every challenge can be solved for three stars, with stars and blueprints
// kept across a reload.
// Run with `npm run e2e` after `npm run build`. Screenshots go to test/e2e/out/.
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../../packages/app-web/", import.meta.url));
const dist = `${root}dist/`;
const out = fileURLToPath(new URL("./out/", import.meta.url));
mkdirSync(out, { recursive: true });
const solutions = JSON.parse(readFileSync(fileURLToPath(new URL("../../packages/core/test/challenges/solutions.json", import.meta.url)), "utf8")).solutions;

// A dumb static file server (no SPA fallback, no build tooling) serving dist/ at /games/rube/.
const BASE = "/games/rube/";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".wasm": "application/wasm" };
const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  if (!url.pathname.startsWith(BASE)) {
    res.statusCode = 404;
    res.end();
    return;
  }
  let file = normalize(join(dist, decodeURIComponent(url.pathname.slice(BASE.length))));
  if (!file.startsWith(dist)) {
    res.statusCode = 403;
    res.end();
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) {
    res.statusCode = 404;
    res.end();
    return;
  }
  res.setHeader("Content-Type", TYPES[extname(file)] ?? "application/octet-stream");
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(4174, r));
const site = `http://localhost:4174${BASE}`;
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
  await page.goto(site);
  await page.waitForFunction(() => "rube" in window, null, { timeout: 30_000 });

  // Title screen, settings and the Steam link.
  await page.getByTestId("title-screen").waitFor();
  await page.screenshot({ path: `${out}title.png` });
  const wishlist = await page.getByTestId("wishlist").getAttribute("href");
  if (!wishlist?.startsWith("https://store.steampowered.com/")) fail(`the Wishlist on Steam link points at ${wishlist}`);
  await page.getByTestId("open-settings").click();
  await page.getByTestId("settings").waitFor();
  await page.getByTestId("setting-volume").fill("40");
  await page.getByRole("button", { name: "Done" }).click();
  if ((await page.evaluate(() => window.rube.game.state.settings.volume)) !== 0.4) fail("the volume setting did not change");
  await page.getByTestId("play").click();

  const cell = (x, y) => page.evaluate(([x, y]) => window.rube.renderer.toClient(x + 0.5, y + 0.5), [x, y]);
  const click = async (x, y, button = "left") => {
    const p = await cell(x, y);
    await page.mouse.click(p.x, p.y, { button });
  };
  const parts = () => page.evaluate(() => window.rube.game.machine.parts.map((p) => `${p.part}@${p.x},${p.y}`).join(" "));
  const coins = () => page.evaluate(() => window.rube.game.state.coins);

  for (const dev of ["viewer.html", "editor.html"]) if (existsSync(`${dist}${dev}`)) fail(`the dev page ${dev} was shipped in the production build`);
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
  if ((await page.evaluate(() => window.rube.game.state.settings.volume)) !== 0.4) fail("settings did not survive a reload");
  await page.screenshot({ path: `${out}reloaded.png` });

  // Challenge 1 by hand: two ramps from the tray with the mouse, run, skip to the result.
  await page.getByTestId("open-challenges").click();
  await page.getByTestId("challenge-list").waitFor();
  if (!(await page.getByTestId("challenge-garage-01").textContent())?.includes("Parts ≤ 11")) fail("the challenge card does not show its star thresholds");
  await page.getByTestId("challenge-garage-01").click();
  await page.getByTestId("challenge-hud").waitFor();
  await page.getByTestId("tray-ramp").click();
  await page.getByRole("button", { name: "2", exact: true }).click(); // length 2
  await click(1, 2);
  await page.getByRole("button", { name: "4", exact: true }).click(); // length 4
  await click(3, 3);
  await page.keyboard.press("Escape");
  const goals = await page.getByTestId("star-goals").textContent();
  if (!goals?.includes("now 11") || !goals.includes("now 12")) fail(`the Stars panel should show Parts 11 and Footprint 12 for the reference ramps: ${goals}`);
  await page.screenshot({ path: `${out}challenge.png` });
  await page.getByTestId("run").click();
  await page.waitForFunction(() => window.rube.game.state.tick > 120, null, { timeout: 15_000 });
  await page.getByTestId("skip").click();
  await page.getByTestId("result").waitFor();
  await page.screenshot({ path: `${out}result.png` });
  const r1 = await page.evaluate(() => window.rube.game.state.result);
  if (r1?.stars !== 3 || r1?.blueprints !== 3) fail(`Downhill with the reference ramps should earn 3 stars and 3 blueprints: ${JSON.stringify(r1)}`);
  for (const m of ["output", "parts", "footprint"]) if (!(await page.getByTestId(`histogram-${m}`).isVisible())) fail(`no ${m} histogram on the result`);
  await page.getByTestId("next-challenge").click();
  if ((await page.evaluate(() => window.rube.game.state.challenge?.id)) !== "garage-02") fail("Next challenge did not open challenge 2");

  // Every other challenge, placed through the same commands the mouse and keys send.
  for (const [id, parts] of Object.entries(solutions)) {
    if (id === "garage-01") continue;
    const r = await page.evaluate(
      async ([id, parts]) => {
        const g = window.rube.game;
        g.startChallenge(id);
        g.clearChallenge();
        for (const p of parts) {
          g.selectTool(p.part);
          for (const [k, v] of Object.entries(p.config ?? {})) g.setToolConfig(k, v);
          const before = g.machine.parts.length;
          g.hoverAt({ x: p.x + 0.5, y: p.y + 0.5 });
          if (g.state.problem) return { problem: g.state.problem };
          g.press({ x: p.x + 0.5, y: p.y + 0.5 }, 0);
          g.release({ x: p.x + 0.5, y: p.y + 0.5 });
          if (g.machine.parts.length !== before + 1) return { problem: `could not place ${p.part}` };
        }
        g.selectTool(null);
        await g.toggleRun();
        g.skipToResult();
        return g.state.result;
      },
      [id, parts],
    );
    console.log(`${id}: ${r?.stars ?? 0} stars, output ${r?.output}, parts ${r?.parts}, footprint ${r?.footprint}`);
    if (r?.stars !== 3) fail(`${id} reference solution: ${JSON.stringify(r)}`);
  }
  await page.getByTestId("result").waitFor();
  await page.screenshot({ path: `${out}result-last.png` });
  await page.evaluate(() => window.rube.saveNow());
  await page.reload();
  await page.waitForFunction(() => "rube" in window, null, { timeout: 30_000 });
  const kept = await page.evaluate(() => ({ blueprints: window.rube.game.state.blueprints, stars: Object.values(window.rube.game.state.records).map((r) => r.stars) }));
  console.log(`After a reload: ${kept.blueprints} blueprints, stars ${kept.stars.join(" ")}.`);
  if (kept.blueprints !== 24 || kept.stars.length !== 8 || kept.stars.some((n) => n !== 3)) fail(`challenge progress did not survive a reload: ${JSON.stringify(kept)}`);
  await page.getByTestId("open-challenges").click();
  await page.screenshot({ path: `${out}challenges-done.png` });
  if (errors.length) fail(`page errors:\n${errors.join("\n")}`);
} catch (e) {
  fail(e instanceof Error ? e.stack ?? e.message : String(e));
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
process.exitCode = failed ? 1 : 0;
