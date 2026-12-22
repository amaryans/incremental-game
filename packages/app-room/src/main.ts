// Third-person test room (an experiment beside the 2D game). The GameController
// and core are the same ones the 2D game uses; only the view, the camera and
// the way input reaches the grid are new.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { RapierBackend, newSave, readSave, writeSave } from "@rube/core";
import type { SaveData } from "@rube/core";
import { GameController, SPEEDS, createHowlerAudio, createStore } from "@rube/ui";
import { aimAtGrid, centreTool, clearDistance } from "./aim.js";
import { Effects } from "./effects.js";
import { Hud } from "./hud.js";
import type { RoomState } from "./hud.js";
import { Inventor } from "./inventor.js";
import { ROOM, SPAWN, solids, stationNear } from "./layout.js";
import { MachineView } from "./machine-view.js";
import { Player, viewDir } from "./player.js";
import { Room } from "./room.js";
import { SoundEffects } from "./sfx.js";

/** Separate from the real game's IndexedDB save, which this page never opens. */
const SAVE_KEY = "rube-test-room";
/** More than the Garage's 30, so every part can be tried within minutes. */
const START_COINS = 400;
const LOOK_SPEED = 0.0022;
const MAX_PITCH = 1.35;

function freshSave(): SaveData {
  const save = newSave();
  const ws = save.workshops[save.current];
  if (ws) ws.coins = START_COINS;
  return save;
}

function loadSave(): SaveData {
  try {
    const json = localStorage.getItem(SAVE_KEY);
    if (json) return readSave(JSON.parse(json));
  } catch (e) {
    console.warn("Could not read the test room's save; starting fresh.", e);
  }
  return freshSave();
}

function start(): void {
  const stage = document.querySelector<HTMLDivElement>("#stage");
  const ui = document.querySelector<HTMLDivElement>("#ui");
  if (!stage || !ui) throw new Error("index.html is missing #stage or #ui");

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  stage.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2b2622);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; // gives the brass something to reflect
  scene.environmentIntensity = 0.45;
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 60);
  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera.updateProjectionMatrix();
  };
  window.addEventListener("resize", resize);
  resize();

  const sfx = new SoundEffects();
  const room = new Room();
  const effects = new Effects();
  const inventor = new Inventor();
  const player = new Player(SPAWN, [], ROOM);
  const view = new MachineView({
    payout: (at, amount, combo) => effects.payout(at, amount, combo),
    cleared: () => effects.clear(),
    changed: (kind) => {
      sfx.play(kind === "placed" ? "place" : "remove");
      if (kind === "placed") inventor.hammer();
    },
    resized: (grid) => {
      room.setGrid(grid);
      player.solids = solids(grid);
    },
  });
  scene.add(room.root, effects.root, inventor.root, view.root);

  const save = loadSave();
  const game = new GameController({ save, makeBackend: () => new RapierBackend(), audio: createHowlerAudio(save.settings.volume) });
  game.attach(view);
  const hud = createStore<RoomState>({ active: false, started: false, near: null, riding: false, panel: false, warning: null });

  let saving = true;
  const store = () => {
    if (!saving) return;
    try {
      localStorage.setItem(SAVE_KEY, writeSave({ ...game.toSave(), lastSeenAt: Date.now() }));
    } catch {
      // Private window or full storage: the room still plays, it just won't be kept.
    }
  };
  window.setInterval(store, 3000);
  window.addEventListener("pagehide", store);

  // ---------------------------------------------------------------- input

  const keys = new Set<string>();
  let yaw = 0;
  let pitch = 0.12;
  let zoom = 3.8;
  let ride: number | null = null;
  let placedAt: { x: number; y: number } | null = null;

  const release = () => {
    keys.clear();
    game.release();
  };
  const enter = () => {
    sfx.unlock();
    const refused = () => hud.set({ warning: "The browser didn't hand over the mouse. Wait a second and try again." });
    try {
      // Older Safari returns nothing here; newer browsers return a promise.
      void Promise.resolve(renderer.domElement.requestPointerLock() as unknown).catch(refused);
    } catch {
      refused();
    }
  };
  document.addEventListener("pointerlockchange", () => {
    const active = document.pointerLockElement === renderer.domElement;
    if (active) hud.set({ active, started: true, panel: false, warning: null });
    else {
      release();
      hud.set({ active });
    }
  });
  window.addEventListener("blur", release);

  createRoot(ui).render(
    createElement(Hud, {
      game,
      room: hud,
      actions: {
        enter,
        closePanel: () => {
          hud.set({ panel: false });
          enter();
        },
        startOver: () => {
          saving = false;
          localStorage.removeItem(SAVE_KEY);
          location.reload();
        },
      },
    }),
  );

  const pullLever = () => {
    if (game.state.mode === "build" && !game.state.hasSource) {
      game.store.set({ problem: "Place a Marble Source first (key 1)", notice: null });
      sfx.play("deny");
      return;
    }
    sfx.play("lever");
    void game.toggleRun();
  };

  const interact = () => {
    switch (hud.get().near) {
      case "lever":
        pullLever();
        break;
      case "bench":
        hud.set({ panel: true });
        document.exitPointerLock();
        break;
      case "hopper": {
        const before = game.state.delivered;
        game.deliver();
        sfx.play(game.state.delivered > before ? "place" : "deny");
        if (game.state.celebrating) document.exitPointerLock();
        break;
      }
      case null:
        break;
    }
  };

  /** The grid point under the crosshair, centred for the part in hand. */
  const aim = () => {
    if (!hud.get().active || ride !== null) return null;
    const at = aimAtGrid(view.size, camera.position, camera.getWorldDirection(new THREE.Vector3()));
    const tool = game.state.tool;
    return at && tool && game.state.mode === "build" ? centreTool(tool, at, view.size) : at;
  };

  document.addEventListener("mousemove", (e) => {
    if (!hud.get().active) return;
    // Some browsers report a wild jump right after capturing the mouse.
    if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
    yaw -= e.movementX * LOOK_SPEED;
    pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch - e.movementY * LOOK_SPEED));
  });
  document.addEventListener("mousedown", (e) => {
    if (!hud.get().active || (e.button !== 0 && e.button !== 2)) return;
    if (game.state.mode === "run") {
      if (ride === null) game.store.set({ notice: "Stop the machine to build (G)", problem: null });
      return;
    }
    const at = aim();
    if (at) {
      const parts = game.state.partCount;
      const placing = e.button === 0 && game.state.tool !== null;
      game.press(at, e.button);
      if (placing && game.state.partCount === parts) sfx.play("deny");
      else if (placing) {
        // Don't show a red "overlaps" ghost over the part that was just placed.
        placedAt = at;
        game.hoverAt(null);
        game.store.set({ problem: null });
      }
    } else if (e.button === 2) game.selectTool(null);
    else game.select(-1);
  });
  document.addEventListener("mouseup", (e) => {
    if (hud.get().active && e.button === 0) game.release();
  });
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  let wheel = 0;
  document.addEventListener(
    "wheel",
    (e) => {
      if (!hud.get().active) return;
      e.preventDefault();
      if (game.state.mode === "build" && game.state.tool?.part === "ramp") {
        wheel += e.deltaY; // trackpads send many small steps
        if (Math.abs(wheel) >= 40) {
          game.resize(wheel < 0 ? 1 : -1);
          wheel = 0;
        }
      } else zoom = Math.min(6, Math.max(1.6, zoom * (1 + e.deltaY * 0.001)));
    },
    { passive: false },
  );

  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("keydown", (e) => {
    if (!hud.get().active) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    keys.add(e.code);
    if (e.repeat) return;
    const digit = /^Digit([1-9])$/.exec(e.code)?.[1];
    if (digit) {
      const i = Number(digit) - 1;
      if (game.state.mode === "run") game.setSpeed(SPEEDS[i] ?? game.state.speed);
      else {
        const part = game.tray[i];
        if (part) game.selectTool(game.state.tool?.part === part ? null : part);
      }
      return;
    }
    switch (e.code) {
      case "KeyE":
        if (ride === null) interact();
        break;
      case "KeyG":
        pullLever();
        break;
      case "KeyR":
        game.rotate();
        break;
      case "KeyF":
        game.flip();
        break;
      case "KeyP":
        game.cyclePattern();
        break;
      case "KeyQ":
        game.selectTool(null);
        break;
      case "KeyZ":
        if (e.shiftKey) game.redo();
        else game.undo();
        break;
      case "KeyV":
        if (ride !== null) ride = null;
        else if (game.state.mode === "run") ride = view.marble(-1)?.id ?? null;
        break;
    }
  });

  // ---------------------------------------------------------------- frame

  const at = new THREE.Vector3();
  const look = new THREE.Vector3();
  let eyeY = player.pos.y;
  let facing = 0;
  let dist = zoom;

  const walkCamera = (dt: number) => {
    // Stairs lift the body in steps; the camera glides.
    eyeY += (player.pos.y - eyeY) * (1 - Math.exp(-dt * 14));
    const dir = viewDir(yaw, pitch);
    const head = { x: player.pos.x, y: eyeY + 1.55, z: player.pos.z };
    const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
    const side = Math.max(0, clearDistance(head, right, 1.1, player.solids, ROOM) - 0.15);
    const shoulder = { x: head.x + right.x * side, y: head.y, z: head.z + right.z * side };
    const back = { x: -dir.x, y: -dir.y, z: -dir.z };
    const room = Math.max(0.05, clearDistance(shoulder, back, zoom + 0.2, player.solids, ROOM) - 0.2);
    dist = room < dist ? room : dist + (room - dist) * (1 - Math.exp(-dt * 6));
    camera.position.set(shoulder.x + back.x * dist, shoulder.y + back.y * dist, shoulder.z + back.z * dist);
    camera.lookAt(at.set(shoulder.x + dir.x * 10, shoulder.y + dir.y * 10, shoulder.z + dir.z * 10));
    inventor.root.visible = dist > 0.7;
  };

  const rideCamera = (dt: number) => {
    const m = ride === null ? null : view.marble(ride);
    if (!m) return;
    const jump = m.id !== ride;
    ride = m.id;
    // Trail just behind and in front of the marble, leaning into its motion.
    at.copy(m.at).addScaledVector(m.vel, -0.12).add(new THREE.Vector3(0, 0.3, 1.25));
    camera.position.lerp(at, jump ? 1 : 1 - Math.exp(-dt * 9));
    look.lerp(m.at, jump ? 1 : 1 - Math.exp(-dt * 16));
    camera.lookAt(look);
    inventor.root.visible = true;
  };

  // For the browser test and debugging. `draw: false` runs everything but the
  // drawing, which is slow on machines without a graphics card.
  const debug = {
    game,
    player,
    view,
    hud,
    camera,
    renderer,
    draw: true,
    look: (y: number, p: number) => {
      yaw = y;
      pitch = p;
    },
  };
  (window as unknown as { room: unknown }).room = debug;

  const frame = (dt: number) => {
    const s = hud.get();
    const on = (code: string) => (s.active && ride === null && keys.has(code) ? 1 : 0);
    player.update(dt, { forward: on("KeyW") + on("ArrowUp") - on("KeyS") - on("ArrowDown"), right: on("KeyD") + on("ArrowRight") - on("KeyA") - on("ArrowLeft"), run: on("ShiftLeft") + on("ShiftRight") > 0, jump: on("Space") > 0 }, yaw);
    const aiming = game.state.tool !== null && game.state.mode === "build";
    // Face where you walk; square up to the machine while holding a part.
    const want = player.speed > 0.4 && !aiming ? Math.atan2(-player.vel.x, -player.vel.z) : aiming ? yaw : facing;
    const turn = Math.atan2(Math.sin(want - facing), Math.cos(want - facing));
    facing += turn * (1 - Math.exp(-dt * 12));
    inventor.root.position.set(player.pos.x, player.pos.y, player.pos.z);
    inventor.root.rotation.y = facing;
    if (inventor.update(dt, { speed: player.speed, onGround: player.onGround, aiming, pitch })) sfx.play("step");

    if (ride !== null && game.state.mode !== "run") ride = null;
    if (ride === null) {
      walkCamera(dt);
      look.copy(at);
    } else rideCamera(dt);
    camera.updateMatrixWorld();

    const near = stationNear(player.pos);
    if (near !== s.near || (ride !== null) !== s.riding) hud.set({ near, riding: ride !== null });
    if (game.state.mode === "build") {
      const cell = aim();
      if (placedAt && (!cell || !game.state.tool || cell.x !== placedAt.x || cell.y !== placedAt.y)) placedAt = null;
      game.hoverAt(placedAt ? null : cell);
    }
    game.frame(dt);
    room.setDelivered(game.state.delivered / game.state.goal);
    room.update(dt, game.state.mode === "run");
    effects.update(dt);
    if (debug.draw) renderer.render(scene, camera);
  };

  let last = performance.now();
  const loop = (now: number) => {
    frame(Math.min(0.25, Math.max(0, (now - last) / 1000)));
    last = now;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  document.querySelector("#boot")?.remove();
}

try {
  start();
} catch (e) {
  console.error(e);
  const boot = document.querySelector("#boot");
  if (boot) boot.textContent = `The workshop failed to start: ${e instanceof Error ? e.message : String(e)}`;
}
