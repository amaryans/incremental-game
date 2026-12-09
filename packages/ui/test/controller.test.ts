import { describe, expect, it } from "vitest";
import { RapierBackend, newSave, readSave } from "@rube/core";
import type { Machine, PlacedPart, SaveData, Snapshot, Tiers } from "@rube/core";
import { GameController } from "../src/controller/GameController.js";
import type { GameView } from "../src/controller/GameController.js";

class FakeView implements GameView {
  machine: Machine | null = null;
  ghost: { part: PlacedPart; valid: boolean } | null = null;
  highlight = -1;
  hidden = -1;
  guides = false;
  curr: Snapshot | null = null;
  tiers: Tiers = {};
  payouts: [number, number][] = [];
  combos: number[] = [];
  frames = 0;
  setTiers(t: Tiers) {
    this.tiers = t;
  }
  setMachine(m: Machine) {
    this.machine = m;
  }
  setGhost(g: { part: PlacedPart; valid: boolean } | null) {
    this.ghost = g;
  }
  setHighlight(i: number) {
    this.highlight = i;
  }
  setHidden(i: number) {
    this.hidden = i;
  }
  setGuides(on: boolean) {
    this.guides = on;
  }
  setSnapshots(_p: Snapshot | null, c: Snapshot | null) {
    this.curr = c;
  }
  payout(part: number, amount: number, combo: number) {
    this.payouts.push([part, amount]);
    this.combos.push(combo);
  }
  clearPopups() {}
  render() {
    this.frames++;
  }
}

/** A fresh save; `coins` overrides the Garage's starting coins. */
function saveWith(coins?: number): SaveData {
  const save = newSave();
  const garage = save.workshops["garage"];
  if (garage && coins !== undefined) garage.coins = coins;
  return save;
}

function setup(save: SaveData = saveWith(10_000)) {
  const sounds: number[] = [];
  const game = new GameController({
    save,
    makeBackend: () => new RapierBackend(),
    audio: { payout: (combo) => sounds.push(combo), setEnabled: () => {} },
  });
  const view = new FakeView();
  game.attach(view);
  return { game, view, sounds };
}

/** Click a cell centre, as the pointer would. */
const at = (x: number, y: number) => ({ x: x + 0.5, y: y + 0.5 });
const click = (game: GameController, x: number, y: number, button: 0 | 2 = 0) => {
  game.press(at(x, y), button);
  game.release(at(x, y));
};

describe("GameController: the M2 'done when' path", () => {
  it("builds Source -> Ramp -> Bin with tray clicks and keys, runs it, and coins tick up", async () => {
    const { game, view, sounds } = setup();
    game.key("1"); // Source
    click(game, 1, 0);
    expect(game.state.tool).toBeNull(); // one Source per machine
    game.key("2"); // Ramp, default length 2
    game.key("]"); // length 3
    click(game, 1, 2);
    game.key("3"); // Bin
    click(game, 5, 4);
    expect(view.machine?.parts).toEqual([
      { part: "source", x: 1, y: 0, rot: 0 },
      { part: "ramp", x: 1, y: 2, rot: 0, config: { length: 3, flip: 0 } },
      { part: "bin", x: 5, y: 4, rot: 0 },
    ]);

    await game.toggleRun();
    expect(game.state.mode).toBe("run");
    for (let i = 0; i < 60 * 5; i++) game.frame(1 / 60); // 5 s of frames at 1x
    expect(game.state.runCoins).toBeGreaterThanOrEqual(3);
    expect(view.payouts.length).toBe(game.state.runCoins);
    expect(view.payouts.every(([part]) => part === 2)).toBe(true);
    expect(sounds).toHaveLength(view.payouts.length);
    expect(game.state.tick).toBe(300);

    await game.toggleRun(); // back to build; coins were banked as they landed
    expect(game.state.mode).toBe("build");
    expect(game.state.coins).toBe(10_000 - 15 + game.state.runCoins);
    expect(view.curr).toBeNull();
  });
});

describe("GameController: build mode", () => {
  it("shows a ghost that turns invalid over another part, and explains why", () => {
    const { game, view } = setup();
    click(game, 0, 0); // nothing selected: no-op
    game.selectTool("bin");
    game.hoverAt(at(4, 4));
    expect(view.ghost).toEqual({ part: { part: "bin", x: 4, y: 4, rot: 0 }, valid: true });
    click(game, 4, 4);
    game.hoverAt(at(4, 4));
    expect(view.ghost?.valid).toBe(false);
    expect(game.state.problem).toMatch(/overlaps/i);
    click(game, 4, 4); // refused
    expect(game.machine.parts).toHaveLength(1);
  });

  it("rotates and flips the tool before placing", () => {
    const { game } = setup();
    game.selectTool("ramp");
    game.key("r");
    game.key("f");
    click(game, 3, 3);
    expect(game.machine.parts[0]).toEqual({ part: "ramp", x: 3, y: 3, rot: 1, config: { length: 2, flip: 1 } });
  });

  it("selects, drags, rotates and deletes placed parts; right-click deletes", () => {
    const { game, view } = setup();
    game.selectTool("ramp");
    click(game, 2, 2);
    game.selectTool("bin");
    click(game, 8, 8);
    game.key("Escape");

    // Drag the ramp by its second cell to a new spot.
    game.press(at(3, 2), 0);
    expect(game.state.selected).toBe(0);
    game.hoverAt(at(6, 5));
    expect(view.hidden).toBe(0);
    expect(view.ghost).toMatchObject({ part: { x: 5, y: 5 }, valid: true });
    game.release(at(6, 5));
    expect(game.machine.parts[0]).toMatchObject({ x: 5, y: 5 });
    expect(view.hidden).toBe(-1);

    // Dragging onto the bin is refused and snaps back.
    game.press(at(5, 5), 0);
    game.hoverAt(at(8, 8));
    expect(view.ghost?.valid).toBe(false);
    game.release(at(8, 8));
    expect(game.machine.parts[0]).toMatchObject({ x: 5, y: 5 });

    game.key("r"); // selected ramp turns into a 1x2 chute
    expect(game.machine.parts[0]).toMatchObject({ rot: 1 });
    click(game, 8, 8, 2); // right-click the bin
    expect(game.machine.parts.map((p) => p.part)).toEqual(["ramp"]);
    game.press(at(5, 5), 0);
    game.release(at(5, 5));
    game.key("Delete");
    expect(game.machine.parts).toEqual([]);
  });

  it("undoes and redoes with Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z", () => {
    const { game } = setup();
    game.selectTool("bin");
    click(game, 1, 1);
    click(game, 2, 1);
    game.key("z", { ctrl: true });
    expect(game.machine.parts).toHaveLength(1);
    game.key("z", { ctrl: true });
    expect(game.machine.parts).toHaveLength(0);
    expect(game.state.canUndo).toBe(false);
    game.key("y", { ctrl: true });
    game.key("Z", { ctrl: true, shift: true });
    expect(game.machine.parts).toHaveLength(2);
    expect(game.state.canRedo).toBe(false);
  });

  it("ignores edits while running", async () => {
    const { game } = setup();
    game.selectTool("source");
    click(game, 1, 0);
    await game.toggleRun();
    game.selectTool("bin");
    click(game, 4, 4);
    game.key("z", { ctrl: true });
    expect(game.machine.parts).toHaveLength(1);
    expect(game.state.canUndo).toBe(true);
    await game.toggleRun();
  });
});

describe("GameController: run mode", () => {
  async function running() {
    const s = setup();
    s.game.selectTool("source");
    click(s.game, 1, 0);
    await s.game.toggleRun();
    return s;
  }

  it("runs 1x / 2x / 4x ticks per 60 Hz frame", async () => {
    const { game } = await running();
    game.frame(1 / 60);
    expect(game.state.tick).toBe(1);
    game.key("2");
    game.frame(1 / 60);
    expect(game.state.tick).toBe(3);
    game.key("3");
    game.frame(1 / 60);
    expect(game.state.tick).toBe(7);
  });

  it("pauses, and steps exactly one tick at a time", async () => {
    const { game } = await running();
    game.key(" ");
    expect(game.state.paused).toBe(true);
    game.frame(1);
    expect(game.state.tick).toBe(0);
    game.key(".");
    game.key(".");
    expect(game.state.tick).toBe(2);
    game.key(" ");
    game.frame(1 / 60);
    expect(game.state.tick).toBe(3);
  });

  it("starts a run with Space and returns to build with Escape", async () => {
    const { game } = setup();
    game.key(" ");
    expect(game.state.mode).toBe("run");
    await new Promise((r) => setTimeout(r, 50));
    game.key("Escape");
    expect(game.state.mode).toBe("build");
  });
});

describe("GameController: Garage economy", () => {
  const build = (game: GameController) => {
    game.selectTool("source");
    click(game, 1, 0);
    game.selectTool("ramp");
    game.key("]");
    click(game, 1, 2);
    game.selectTool("bin");
    click(game, 5, 4);
  };

  it("starts with 30 coins, charges for parts at rising prices and refunds deletes in full", () => {
    const { game } = setup(saveWith());
    expect(game.state.coins).toBe(30);
    expect(game.state.costs).toMatchObject({ source: 0, ramp: 5, bin: 10, funnel: 15, bumper: 25, splitter: 40, domino: 60, seesaw: 80 });
    build(game);
    expect(game.state.coins).toBe(15);
    expect(game.state.costs["bin"]).toBe(12);
    click(game, 5, 4, 2); // right-click deletes the bin
    expect(game.state.coins).toBe(25);
    game.undo();
    expect(game.state.coins).toBe(15);
  });

  it("refuses parts the player can't afford and says why on the ghost", () => {
    const { game, view } = setup(saveWith(20));
    game.selectTool("bumper");
    game.hoverAt(at(6, 6));
    expect(view.ghost?.valid).toBe(false);
    expect(game.state.problem).toBe("Needs 25 coins (you have 20)");
    click(game, 6, 6);
    expect(game.machine.parts).toEqual([]);
  });

  it("buys tiers that the next run uses, and upgrades every copy", async () => {
    const { game, view } = setup(saveWith(1000));
    build(game);
    game.upgrade("bin");
    expect(game.state.coins).toBe(1000 - 15 - 600);
    expect(game.state.tiers).toEqual({ bin: 2 });
    expect(view.tiers).toEqual({ bin: 2 });
    expect(game.state.tierPrices["bin"]).toBe(2400);
    game.upgrade("bin");
    expect(game.state.problem).toBe("Needs 2400 coins (you have 385)");
    await game.toggleRun();
    for (let i = 0; i < 60 * 3; i++) game.frame(1 / 60);
    expect(view.payouts.length).toBeGreaterThan(0);
    expect(view.payouts.every(([, amount]) => amount === 3)).toBe(true);
  });

  it("expands the grid two columns at a time, and undo never shrinks it", () => {
    const { game, view } = setup(saveWith(500));
    game.selectTool("bin");
    click(game, 15, 5);
    game.expandGrid();
    expect(view.machine?.grid).toEqual({ w: 18, h: 12 });
    expect(game.state.coins).toBe(500 - 10 - 300);
    expect(game.state.expandPrice).toBe(750);
    click(game, 17, 5);
    game.undo();
    game.undo();
    expect(game.machine.grid).toEqual({ w: 18, h: 12 });
    expect(game.machine.parts).toEqual([]);
  });

  it("delivers coins to the Grand Contraption and celebrates at the goal", () => {
    const { game } = setup(saveWith(10_500.5));
    game.deliver();
    expect(game.state).toMatchObject({ delivered: 10_000, completed: true, celebrating: true, coins: 500.5 });
    game.key("Escape");
    expect(game.state.celebrating).toBe(false);
    game.deliver(); // nothing left to deliver: the goal is met
    expect(game.state.delivered).toBe(10_000);
  });

  it("exports a machine code and imports it, paying for the parts", () => {
    const a = setup(saveWith(1000));
    build(a.game);
    a.game.upgrade("bin");
    const code = a.game.exportCode();
    expect(code).toMatch(/^RUBE1:/);
    const b = setup(saveWith(100));
    expect(b.game.importCode(code)).toBeNull();
    expect(b.game.machine.parts).toEqual(a.game.machine.parts);
    expect(b.game.state.coins).toBe(85);
    expect(b.game.importCode("RUBE1:nonsense")).toMatch(/damaged/);
    const poor = setup(saveWith(3));
    expect(poor.game.importCode(code)).toBe("Needs 15 coins (you have 3)");
  });

  it("saves and restores coins, tiers, machine and delivery", () => {
    const a = setup(saveWith(2000));
    build(a.game);
    a.game.upgrade("source");
    a.game.expandGrid();
    a.game.deliver();
    const save = readSave(JSON.parse(JSON.stringify(a.game.toSave())));
    const b = setup(save);
    expect(b.game.machine).toEqual(a.game.machine);
    expect(b.game.state).toMatchObject({ coins: a.game.state.coins, delivered: a.game.state.delivered, tiers: { source: 2 }, grid: { w: 18, h: 12 } });
  });
});

describe("GameController: challenges", () => {
  const solution03: PlacedPart[] = [{ part: "splitter", x: 5, y: 2, rot: 0, config: { pattern: 0, flip: 0 } }];

  it("opens a challenge with its fixed parts and limited tray, at tier 1", () => {
    const save = saveWith(10_000);
    save.tiers = { bin: 3 };
    const { game, view } = setup(save);
    game.showChallenges();
    expect(game.state.screen).toBe("challenges");
    expect(game.challenges).toHaveLength(8);
    game.startChallenge("garage-03");
    expect(game.state.screen).toBe("challenge");
    expect(game.state.challenge).toMatchObject({ id: "garage-03", title: "Every Bin Counts", number: 3, count: 8, goal: "Get a marble into every Bin within 30 seconds." });
    expect(game.tray).toEqual(["splitter", "ramp"]);
    expect(game.state.trayLeft).toEqual({ splitter: 1, ramp: 2 });
    expect(game.state.fixedCount).toBe(3);
    expect(game.machine.grid).toEqual({ w: 12, h: 10 });
    expect(view.tiers).toEqual({});
    expect(game.state.costs["splitter"]).toBe(0);
    expect(game.state.expandPrice).toBeNull();
  });

  it("keeps fixed parts fixed and the tray limited", () => {
    const { game } = setup();
    game.startChallenge("garage-03");
    click(game, 5, 0, 2); // right-click the Source
    expect(game.machine.parts).toHaveLength(3);
    expect(game.state.problem).toBe("That part is fixed in this challenge");
    game.press(at(2, 9), 0); // try to drag a fixed Bin
    game.hoverAt(at(4, 9));
    game.release(at(4, 9));
    expect(game.machine.parts[1]).toMatchObject({ x: 2, y: 9 });
    game.key("1"); // Splitter
    click(game, 5, 2);
    expect(game.state.trayLeft).toEqual({ splitter: 0, ramp: 2 });
    game.hoverAt(at(7, 4));
    expect(game.state.problem).toBe("The tray only has 1 Splitter");
    game.key("3"); // not in this tray
    expect(game.state.tool?.part).toBe("splitter");
    expect(game.importCode("RUBE1:x")).toBe("Machine codes are for the Bench");
  });

  it("shows the star thresholds and where the build stands while building", () => {
    const { game } = setup();
    game.startChallenge("garage-01");
    expect(game.state.starGoals).toEqual({ parts: 0, partsMax: 11, footprint: 0, footprintMax: 12 });
    game.key("1"); // Ramp, default length 2
    click(game, 1, 2);
    click(game, 3, 4);
    expect(game.state.starGoals).toMatchObject({ parts: 11, footprint: 12 });
    click(game, 5, 5);
    expect(game.state.starGoals).toMatchObject({ parts: 18, footprint: 24 });
    game.showChallenges();
    game.openBench();
    expect(game.state.starGoals).toBeNull();
  });

  it("runs for the window, scores the run, pays blueprints and keeps the Bench's coins apart", async () => {
    const { game } = setup(saveWith(500));
    game.startChallenge("garage-03");
    game.key("1");
    click(game, 5, 2);
    await game.toggleRun();
    expect(game.state.challenge?.value).toBe(0);
    for (let i = 0; i < 400 && !game.state.result; i++) game.frame(0.1);
    const r = game.state.result;
    expect(r).toMatchObject({ challenge: "garage-03", met: true, stars: 3, parts: 40, footprint: 1, blueprints: 3, binsHit: 2, binsTotal: 2 });
    expect(game.state.tick).toBe(1800);
    expect(game.state.challenge?.met).toBe(true);
    expect(game.state.blueprints).toBe(3);
    expect(game.state.coins).toBe(500);
    game.frame(1); // nothing runs past the window
    expect(game.state.tick).toBe(1800);
    const save = game.toSave();
    expect(save.currencies.blueprints).toBe(3);
    expect(save.challenges["garage-03"]).toMatchObject({ stars: 3, parts: 40, footprint: 1, solution: solution03 });
    expect(save.workshops["garage"]?.coins).toBe(500);
    game.closeResult();
    expect(game.state.mode).toBe("build");
    expect(game.state.result).toBeNull();
  });

  it("skips to the same result instantly, and pays nothing for stars already earned", async () => {
    const { game } = setup();
    game.startChallenge("garage-03");
    game.key("1");
    click(game, 5, 2);
    await game.toggleRun();
    game.frame(0.5);
    game.skipToResult();
    const first = game.state.result;
    expect(first).toMatchObject({ met: true, stars: 3, blueprints: 3 });
    game.closeResult();
    await game.toggleRun();
    game.skipToResult();
    expect(game.state.result).toMatchObject({ ...first, blueprints: 0, improved: { stars: false, output: false, parts: false, footprint: false } });
    expect(game.state.blueprints).toBe(3);
  });

  it("scores a run that misses as no stars", async () => {
    const { game } = setup();
    game.startChallenge("garage-03");
    await game.toggleRun();
    game.skipToResult();
    expect(game.state.result).toMatchObject({ met: false, stars: 0, blueprints: 0 });
    expect(game.state.records["garage-03"]).toMatchObject({ stars: 0, draft: [] });
  });

  it("reopens a challenge as the player left it, and moves on to the next", () => {
    const { game } = setup();
    game.startChallenge("garage-03");
    game.key("2"); // Ramp
    click(game, 1, 4);
    game.showChallenges();
    game.openBench();
    expect(game.state.screen).toBe("bench");
    expect(game.machine.grid).toEqual({ w: 16, h: 12 });
    const save = game.toSave();
    expect(save.challenges["garage-03"]?.draft).toHaveLength(1);
    const again = setup(readSave(JSON.parse(JSON.stringify(save))));
    again.game.startChallenge("garage-03");
    expect(again.game.machine.parts).toHaveLength(4);
    again.game.clearChallenge();
    expect(again.game.machine.parts).toHaveLength(3);
    again.game.nextChallenge();
    expect(again.game.state.challenge?.id).toBe("garage-04");
  });

  it("starts runs at the speed chosen in settings, and keeps settings in the save", async () => {
    const { game } = setup();
    game.setSettings({ defaultSpeed: 4, volume: 0.3, showHelp: false });
    game.key("1");
    click(game, 1, 0);
    await game.toggleRun();
    expect(game.state.speed).toBe(4);
    expect(game.toSave().settings).toEqual({ sound: true, volume: 0.3, defaultSpeed: 4, showHelp: false });
  });

  it("ignores build keys on the title screen", () => {
    const save = saveWith(100);
    const game = new GameController({ save, makeBackend: () => new RapierBackend(), screen: "title" });
    expect(game.state.screen).toBe("title");
    expect(game.key("1")).toBe(false);
    expect(game.state.tool).toBeNull();
    game.openBench();
    expect(game.key("1")).toBe(true);
  });

  it("starts over from a fresh save but keeps settings", () => {
    const { game } = setup();
    game.setSettings({ volume: 0.2 });
    game.key("1");
    click(game, 1, 0);
    const fresh = game.resetProgress();
    expect(fresh.workshops["garage"]?.machine.parts).toEqual([]);
    expect(fresh.settings.volume).toBe(0.2);
    expect(game.machine.parts).toEqual([]);
    expect(game.state.screen).toBe("title");
  });
});

describe("GameController: the level editor's sandbox", () => {
  it("places any Garage part for free, resizes the grid, and playtests without recording", async () => {
    const game = new GameController({ makeBackend: () => new RapierBackend(), screen: "design" });
    game.attach(new FakeView());
    expect(game.state.screen).toBe("design");
    expect(game.machine.grid).toEqual({ w: 12, h: 10 });
    expect(game.setDesignGrid(14, 9)).toBeNull();
    expect(game.machine.grid).toEqual({ w: 14, h: 9 });
    game.key("1");
    click(game, 5, 0);
    for (const [x, y] of [[2, 8], [8, 8], [11, 8]]) {
      game.key("3");
      click(game, x ?? 0, y ?? 0);
    }
    expect(game.machine.parts).toHaveLength(4);
    expect(game.state.costs["bin"]).toBe(0);
    expect(game.setDesignGrid(10, 9)).toBe("A part would fall outside the grid");
    const def = {
      id: "test",
      workshop: 1 as const,
      title: "Test",
      grid: game.machine.grid,
      fixed: game.machine.parts,
      tray: { splitter: 1 },
      target: { type: "coinsInWindow" as const, coins: 1, windowTicks: 600 },
      stars: { partsCostMax: 40, footprintMax: 1 },
      rewards: { blueprints: [1, 1, 1] as [number, number, number] },
    };
    game.playtest(def);
    expect(game.state.challenge?.playtest).toBe(true);
    await game.toggleRun();
    game.skipToResult();
    expect(game.state.result).toMatchObject({ met: false, blueprints: 0 });
    expect(game.toSave().challenges).toEqual({});
    game.backToDesign();
    expect(game.state.screen).toBe("design");
    expect(game.machine.parts).toHaveLength(4);
  });
});
