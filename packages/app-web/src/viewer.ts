// Dev-only machine viewer (issue #10): paste a machine code, or pick a golden
// replay fixture, and watch it run in the real renderer, read-only. Shows the
// tick, coins and the live RunResult hash so a golden replay can be checked by
// eye against its committed hash. Same Sim and renderer as the game; no special
// simulation path. Served by `npm run dev` at /viewer.html and left out of the
// production build (vite.config.ts builds index.html only).
import { FixedStepper, RUN_SEED, RapierBackend, createSim, decodeMachine } from "@rube/core";
import type { Machine, RunResult, Sim, Snapshot, Tiers } from "@rube/core";
import { MachineRenderer } from "@rube/render";
import expectedJson from "../../core/test/golden/expected.json" with { type: "json" };

interface Golden {
  description: string;
  tiers?: Tiers;
  machine: Machine;
}

const GOLDEN_TICKS = 1800;
const fixtures = import.meta.glob<Golden>("../../core/test/golden/machines/*.json", { eager: true, import: "default" });
const expected = expectedJson as Record<string, Record<string, RunResult>>;

const $ = <T extends HTMLElement>(id: string) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`viewer.html is missing #${id}`);
  return el as T;
};

async function start(): Promise<void> {
  const renderer = await MachineRenderer.create($("stage"), { manifestUrl: new URL("manifest.json", document.baseURI).href });
  const stepper = new FixedStepper();
  const backendName = new RapierBackend().name;
  let sim: Sim | null = null;
  let loaded: { machine: Machine; tiers: Tiers; expect?: RunResult | undefined } | null = null;
  let playing = false;
  let speed = 1;
  let prev: Snapshot | null = null;
  let curr: Snapshot | null = null;
  let combo = 0;

  const select = $<HTMLSelectElement>("fixture");
  for (const path of Object.keys(fixtures).sort()) {
    const name = path.split("/").pop()?.replace(/\.json$/, "") ?? path;
    const opt = document.createElement("option");
    opt.value = path;
    opt.textContent = name;
    opt.title = fixtures[path]?.description ?? "";
    select.appendChild(opt);
  }

  const show = () => {
    if (!sim) return;
    const r = sim.result();
    $("tick").textContent = String(r.ticks);
    $("coins").textContent = String(r.coins);
    $("combo").textContent = String(combo);
    $("hash").textContent = r.hash;
    const exp = loaded?.expect;
    const out = $("expected");
    if (!exp) out.textContent = "";
    else if (r.ticks < GOLDEN_TICKS) out.innerHTML = `golden at ${GOLDEN_TICKS}: <code>${exp.hash}</code>`;
    else if (r.ticks === GOLDEN_TICKS) {
      const ok = r.hash === exp.hash && r.coins === exp.coins;
      out.innerHTML = `<span class="${ok ? "ok" : "bad"}">${ok ? "matches" : "DIFFERS from"} golden <code>${exp.hash}</code></span>`;
    } else out.textContent = "(past the golden length)";
  };

  const setPlaying = (on: boolean) => {
    playing = on;
    $("play").textContent = on ? "❚❚ Pause" : "▶ Play";
  };

  const step = (n: number) => {
    if (!sim) return;
    for (let i = 0; i < n; i++) {
      if (i === n - 1) prev = n === 1 ? curr : sim.snapshot();
      sim.step();
    }
    curr = sim.snapshot();
    for (const e of sim.drainEvents()) {
      if (e.type !== "payout") continue;
      combo = Math.max(combo, e.combo);
      renderer.payout(e.part, e.amount, e.combo, e.multiplier);
    }
    renderer.setSnapshots(prev, curr);
    show();
  };

  const reset = async () => {
    if (!loaded) return;
    sim?.dispose();
    sim = null;
    const next = createSim(() => new RapierBackend());
    await next.load(loaded.machine, RUN_SEED, { tiers: loaded.tiers });
    sim = next;
    renderer.setTiers(loaded.tiers);
    renderer.setMachine(loaded.machine);
    renderer.setGuides(false);
    renderer.clearPopups();
    stepper.reset();
    prev = null;
    curr = sim.snapshot();
    combo = 0;
    renderer.setSnapshots(null, curr);
    setPlaying(false);
    show();
  };

  const open = async (machine: Machine, tiers: Tiers, exp?: RunResult) => {
    $("error").textContent = "";
    loaded = { machine, tiers, expect: exp };
    await reset();
  };

  $("load").addEventListener("click", () => {
    try {
      const { machine, tiers } = decodeMachine($<HTMLTextAreaElement>("code").value);
      select.value = "";
      void open(machine, tiers);
    } catch (e) {
      $("error").textContent = e instanceof Error ? e.message : String(e);
    }
  });
  select.addEventListener("change", () => {
    const golden = fixtures[select.value];
    if (!golden) return;
    const name = select.value.split("/").pop()?.replace(/\.json$/, "") ?? "";
    void open(golden.machine, golden.tiers ?? {}, expected[backendName]?.[name]);
  });
  $("play").addEventListener("click", () => setPlaying(!playing));
  $("step").addEventListener("click", () => {
    setPlaying(false);
    step(1);
  });
  $("reset").addEventListener("click", () => void reset());
  $("to1800").addEventListener("click", () => {
    if (!sim) return;
    setPlaying(false);
    const left = GOLDEN_TICKS - sim.result().ticks;
    if (left > 0) step(left);
  });
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-speed]")) {
    b.addEventListener("click", () => {
      speed = Number(b.dataset["speed"]);
      for (const o of document.querySelectorAll("[data-speed]")) o.classList.toggle("on", o === b);
    });
  }

  let last = performance.now();
  const frame = (now: number) => {
    const dt = (now - last) / 1000;
    last = now;
    let alpha = 1;
    if (sim && playing) {
      const n = stepper.advance(dt, speed);
      if (n > 0) step(n);
      alpha = stepper.alpha;
    }
    renderer.render(alpha, playing ? dt * speed : 0, dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  (window as unknown as { viewer: unknown }).viewer = { open, step, result: () => sim?.result() ?? null, select };
  const first = Object.keys(fixtures).sort()[0];
  if (first) {
    select.value = first;
    select.dispatchEvent(new Event("change"));
  }
}

start().catch((e: unknown) => {
  console.error(e);
  $("error").textContent = `The viewer failed to start: ${e instanceof Error ? e.message : String(e)}`;
});
