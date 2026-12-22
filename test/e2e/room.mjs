// Browser test of the third-person test room: walk with the keyboard, aim at
// the frame, place parts with real clicks, pull the lever, see coins, ride a
// marble, use the workbench, climb to the catwalk, reload and keep the save.
// Run with `npm run e2e:room` after `npm run build -w @rube/app-room`.
// Screenshots go to test/e2e/out/.
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { preview } from "vite";

const root = fileURLToPath(new URL("../../packages/app-room/", import.meta.url));
const out = fileURLToPath(new URL("./out/", import.meta.url));
mkdirSync(out, { recursive: true });
const server = await preview({ root, configFile: `${root}vite.config.ts`, preview: { port: 4175, strictPort: true } });
const browser = await chromium.launch();
const check = (ok, what) => {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok: ${what}`);
};
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  // Without a graphics card a frame takes a good part of a second, so only draw for screenshots.
  const shot = async (name) => {
    await page.evaluate(() => {
      window.room.draw = true;
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    await page.screenshot({ path: `${out}room-${name}.png` });
    await page.evaluate(() => (window.room.draw = false));
  };
  const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 60_000, polling: 100 });
  const state = () => page.evaluate(() => {
    const { coins, mode, partCount, problem, runCoins, tick } = window.room.game.state;
    return { coins, mode, partCount, problem, runCoins, tick, pos: { ...window.room.player.pos }, near: window.room.hud.get().near };
  });
  /** Turns the camera until the crosshair is on a grid point (the camera orbits, so it takes a few tries). */
  const aimAt = async (x, y) => {
    for (let i = 0; i < 7; i++) {
      await page.evaluate(([gx, gy]) => {
        const { view, camera, look } = window.room;
        const d = view.toRoom(gx, gy).sub(camera.position).normalize();
        look(Math.atan2(-d.x, -d.z), Math.asin(d.y));
        return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, [x, y]);
    }
  };
  /** Walks with W until `done` says so. */
  const walk = async (yaw, done) => {
    await page.evaluate((y) => window.room.look(y, 0), yaw);
    await page.keyboard.down("w");
    await wait(done);
    await page.keyboard.up("w");
  };

  await page.goto(server.resolvedUrls.local[0]);
  await page.getByTestId("start").waitFor({ timeout: 60_000 });
  await wait(() => "room" in window);
  await shot("0-start");
  await page.getByTestId("enter").click();
  await wait(() => window.room.hud.get().active);
  check(true, "stepping inside captures the mouse");

  // Build Source -> Bumper -> Ramp -> Bin, plus a domino row, by aiming and clicking.
  const place = async (key, x, y) => {
    const before = (await state()).partCount;
    if (key) await page.keyboard.press(key); // null keeps the part in hand
    await aimAt(x, y);
    await page.mouse.down();
    await page.mouse.up();
    const s = await state();
    check(s.partCount === before + 1, `key ${key ?? "(same)"} placed a part at ${x}, ${y}${s.problem ? ` (${s.problem})` : ""}`);
  };
  await place("1", 5.5, 2.5);
  await page.waitForTimeout(400);
  await shot("1-first-part");
  await place("2", 6, 5.5);
  await page.keyboard.press("q");
  await place("3", 8.5, 8.5);
  await place(null, 7.5, 8.5);
  await page.keyboard.press("q");
  await page.keyboard.press("7");
  await aimAt(9.5, 10.5);
  await page.waitForTimeout(500);
  await shot("2-ghost");
  await page.keyboard.press("q");

  // Hold click to move a part, then undo.
  const binAt = () => page.evaluate(() => window.room.game.machine.parts.at(-1));
  await aimAt(7.5, 8.5);
  await page.mouse.down();
  await aimAt(3.5, 9.5);
  await page.mouse.up();
  const moved = await binAt();
  check(moved.x === 3 && moved.y === 9, "holding click moves a part");
  await page.keyboard.press("z");
  check((await binAt()).x === 7, "Z puts it back");

  // Walk to the lever and pull it.
  await page.evaluate(() => (window.room.player.pos.x = -6.2));
  await walk(0, () => window.room.hud.get().near === "lever");
  await page.getByTestId("prompt").waitFor();
  await shot("3-lever");
  const before = (await state()).coins;
  await page.keyboard.press("e");
  await wait(() => window.room.game.state.runCoins >= 3);
  check((await state()).coins > before, "the lever starts the machine and coins arrive");
  await page.evaluate(() => Object.assign(window.room.player.pos, { x: -1, y: 0, z: 5.2 }));
  await aimAt(8, 6);
  await wait(() => window.room.game.state.runCoins >= 5);
  await shot("4-running");
  await page.keyboard.press("v");
  await wait(() => window.room.hud.get().riding);
  await page.waitForTimeout(1200);
  await shot("5-ride");
  await page.keyboard.press("v");
  await page.keyboard.press("g");
  check((await state()).mode === "build", "G stops the machine from afar");

  // Up the stairs to the catwalk.
  await page.evaluate(() => Object.assign(window.room.player.pos, { x: 9.1, y: 0, z: 9.6 }));
  await walk(Math.PI / 2, () => window.room.player.pos.x < 1);
  check((await state()).pos.y > 2.3, "the stairs lead up to the catwalk");
  await page.evaluate(() => window.room.look(0.15, -0.05));
  await page.waitForTimeout(500);
  await shot("6-catwalk");

  // The workbench.
  await page.evaluate(() => Object.assign(window.room.player.pos, { x: -6, y: 0, z: 4.3 }));
  await walk(Math.PI / 2, () => window.room.hud.get().near === "bench");
  await page.keyboard.press("e");
  await page.getByTestId("bench").waitFor();
  await page.getByText("Upgrade: 600").first().waitFor();
  await shot("7-bench");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  const kept = await state();
  await page.reload();
  await wait(() => "room" in window);
  const after = await state();
  check(after.partCount === kept.partCount && after.coins === kept.coins, "a reload keeps the machine and coins");
  check(errors.length === 0, `no page errors ${errors.join("; ")}`);
} finally {
  await browser.close();
  await server.close();
}
