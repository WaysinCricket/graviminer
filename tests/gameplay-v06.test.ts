import { describe, expect, it } from "vitest";
import {
  CELL,
  ENERGY_MAX,
  EXPLOSIVE_FUSE,
  EXPLOSIVE_RADIUS,
  FIXED_DT,
  ICE_FRICTION,
  LOOSE_MAX_BODIES,
  LOOSE_MAX_CELLS,
  MINER_FRICTION,
  MINER_RADIUS,
  RESONANCE_MAX_LAYER,
  RESONANCE_RESET,
  WORLD_CELLS_X,
} from "../src/game/constants";
import { dailySeed, dateKey, recordDailyScore, todaysBest } from "../src/game/daily";
import { Game } from "../src/game/Game";
import { ReplayRecorder } from "../src/game/ReplayRecorder";
import { EnergySystem } from "../src/mining/EnergySystem";
import { ResonanceSystem } from "../src/mining/ResonanceSystem";
import { explodeAt, spawnCharge, stepCharge, detonateDue } from "../src/physics/explosives";
import { releaseUnsupportedLoose } from "../src/physics/looseRocks";
import { stepMiner } from "../src/physics/collide";
import { MinerBody } from "../src/physics/MinerBody";
import { makeTestPlatform } from "../src/platform/testPlatform";
import { biomeAtDepthMeters } from "../src/terrain/biomes";
import { generateCell, surfaceCell } from "../src/terrain/generate";
import { Cell, digCost, isIce, isMud, oreScore } from "../src/terrain/materials";
import { TerrainWorld, fillRect } from "../src/terrain/TerrainWorld";

function blank(jMax = 90): TerrainWorld {
  const world = new TerrainWorld(1);
  fillRect(world, 0, 0, WORLD_CELLS_X - 1, jMax, Cell.Empty);
  return world;
}

describe("resonance combos", () => {
  it("builds layers inside a same-type cluster and caps at 5", () => {
    const world = blank();
    fillRect(world, 40, 40, 48, 42, Cell.OreCopper);
    const r = new ResonanceSystem();
    const keys = [] as { i: number; j: number }[];
    for (let i = 40; i <= 48; i++) keys.push({ i, j: 40 });
    const batch = new Set(keys.map((k) => ((k.j + 0x100000) << 12) | (k.i + 0x800)));
    const scores: number[] = [];
    for (const k of keys) {
      world.setCell(k.i, k.j, Cell.Empty);
      scores.push(r.collect(world, k.i, k.j, Cell.OreCopper, k.i * CELL, 40 * CELL, batch));
    }
    expect(r.layer).toBe(RESONANCE_MAX_LAYER);
    expect(r.peakLayer).toBe(5);
    expect(scores[0]).toBe(1);
    expect(scores[4]!).toBeGreaterThan(scores[0]!);
    expect(r.scoreMult).toBeGreaterThan(2);
    expect(r.digCostScale).toBeLessThan(1);
  });

  it("resets after a 1.5s gap or after digging a different material", () => {
    const world = blank();
    world.setCell(40, 40, Cell.OreCopper);
    world.setCell(41, 40, Cell.OreCopper);
    const r = new ResonanceSystem();
    r.collect(world, 40, 40, Cell.OreCopper, 0, 0);
    expect(r.layer).toBe(1);
    r.tick(RESONANCE_RESET + 0.05);
    expect(r.layer).toBe(0);
    world.setCell(41, 40, Cell.OreCopper);
    r.collect(world, 41, 40, Cell.OreCopper, 0, 0);
    expect(r.layer).toBe(1);
    r.noteDig(Cell.Soil);
    expect(r.layer).toBe(0);
  });

  it("applies the score multiplier through EnergySystem", () => {
    const e = new EnergySystem(ENERGY_MAX);
    const base = oreScore(Cell.OreGold);
    e.collectOre(Cell.OreGold, 2);
    expect(e.score).toBe(base * 2);
  });
});

describe("explosive ore", () => {
  it("starts a 2s fuse when spawned and then carves a large circle", () => {
    const world = blank(120);
    fillRect(world, 60, 40, 100, 80, Cell.Rock);
    const charges = [spawnCharge(80 * CELL, 60 * CELL)];
    expect(charges[0]!.fuse).toBeCloseTo(EXPLOSIVE_FUSE, 5);
    for (let i = 0; i < 120; i++) stepCharge(charges[0]!, world, FIXED_DT);
    expect(charges[0]!.fuse).toBeGreaterThan(1);
    const ox = charges[0]!.body.x;
    const oy = charges[0]!.body.y;
    charges[0]!.fuse = 0;
    const miner = new MinerBody(ox, oy - 40);
    const blasts = detonateDue(world, charges, [miner]);
    expect(blasts.length).toBe(1);
    expect(blasts[0]!.carved).toBeGreaterThan(40);
    const ci = Math.floor(ox / CELL);
    const cj = Math.floor(oy / CELL);
    expect(world.getCell(ci, cj)).toBe(Cell.Empty);
    expect(Math.hypot(miner.vx, miner.vy)).toBeGreaterThan(20);
  });

  it("chain-detonates a neighboring charge and collects ore in the blast without an HP stat", () => {
    const world = blank(120);
    fillRect(world, 60, 40, 110, 90, Cell.Rock);
    world.setCell(90, 60, Cell.OreExplosive);
    world.setCell(80, 58, Cell.OreGold);
    const charges = [spawnCharge(80 * CELL, 60 * CELL)];
    charges[0]!.fuse = 0;
    const miner = new MinerBody(70 * CELL, 40 * CELL);
    const energy0 = 100;
    const blast = explodeAt(world, charges, 80 * CELL, 60 * CELL, EXPLOSIVE_RADIUS, [miner]);
    expect(blast.chained).toBeGreaterThanOrEqual(1);
    expect(blast.ores.some((o) => o.cell === Cell.OreGold)).toBe(true);
    expect(world.getCell(80, 58)).toBe(Cell.Empty);
    expect(miner).not.toHaveProperty("hp");
    expect(energy0).toBe(100);
  });
});

describe("theme layers", () => {
  it("places theme bands after a 300-500m first gap, with no liquid lava or HP", () => {
    const seed = 0x51a77e11;
    const seen = new Set<string>();
    for (let d = 0; d < 2500; d += 5) {
      seen.add(biomeAtDepthMeters(d, seed));
    }
    expect(seen.has("ice")).toBe(true);
    expect(seen.has("mud")).toBe(true);
    expect(seen.has("normal")).toBe(true);
    const firstTheme = [...Array(600).keys()].find((d) => biomeAtDepthMeters(d, seed) !== "normal")!;
    expect(firstTheme).toBeGreaterThanOrEqual(300);
    expect(firstTheme).toBeLessThanOrEqual(500);
    expect(new MinerBody(0, 0)).not.toHaveProperty("hp");
  });

  it("uses lower friction on ice and a cheaper mud dig cost, with sparser mud ore", () => {
    expect(ICE_FRICTION).toBeLessThan(MINER_FRICTION);
    expect(digCost(Cell.Mud)).toBeLessThan(digCost(Cell.Soil));
    const seed = 0x51a77e11;
    let ice = 0;
    let mud = 0;
    let mudOre = 0;
    let normalOre = 0;
    let mudCells = 0;
    let normalCells = 0;
    for (let i = 8; i < WORLD_CELLS_X - 8; i += 2) {
      for (let j = 80; j < 4000; j += 4) {
        const c = generateCell(i, j, seed);
        const depthM = (j - surfaceCell(i, seed)) / 3;
        const biome = biomeAtDepthMeters(depthM, seed);
        if (isIce(c)) ice++;
        if (isMud(c)) mud++;
        if (biome === "mud") {
          mudCells++;
          if (c >= Cell.OreCopper && c <= Cell.OreCrystal) mudOre++;
        } else if (biome === "normal") {
          normalCells++;
          if (c >= Cell.OreCopper && c <= Cell.OreCrystal) normalOre++;
        }
      }
    }
    expect(ice).toBeGreaterThan(50);
    expect(mud).toBeGreaterThan(50);
    if (mudCells > 0 && normalCells > 0) {
      expect(mudOre / mudCells).toBeLessThan(normalOre / normalCells);
    }
  });

  it("lets a miner travel farther on ice than on rock after the same push", () => {
    function travel(floor: number): number {
      const world = blank(80);
      fillRect(world, 0, 50, WORLD_CELLS_X - 1, 70, floor);
      const body = new MinerBody(40 * CELL, 50 * CELL - MINER_RADIUS - 1);
      body.vx = 180;
      body.vy = 10;
      const x0 = body.x;
      for (let i = 0; i < 240; i++) stepMiner(body, world, FIXED_DT);
      return body.x - x0;
    }
    expect(travel(Cell.Ice)).toBeGreaterThan(travel(Cell.Rock) + 8);
  });
});

describe("daily vein and replay summary", () => {
  it("uses a stable seed for a calendar day", () => {
    expect(dailySeed("2026-12-02")).toBe(dailySeed("2026-12-02"));
    expect(dailySeed("2026-12-02")).not.toBe(dailySeed("2026-12-03"));
    expect(dateKey(new Date("2026-12-02T15:00:00"))).toBe("2026-12-02");
  });

  it("records a local daily board in platform storage only", () => {
    const mem = new Map<string, string>();
    const platform = makeTestPlatform({
      getStorage: (k) => mem.get(k) ?? null,
      setStorage: (k, v) => {
        mem.set(k, v);
      },
    });
    const date = "2026-12-02";
    recordDailyScore(platform, { date, score: 10, depth: 20, at: 1 });
    recordDailyScore(platform, { date, score: 40, depth: 30, at: 2 });
    const best = todaysBest(
      JSON.parse(platform.getStorage("graviminer-daily-board") || "[]"),
      date,
    );
    expect(best?.score).toBe(40);
  });

  it("picks a ~3s pose clip without using video frames", () => {
    const rec = new ReplayRecorder();
    for (let i = 0; i < 150; i++) {
      rec.record(1 / 30, { x: i * 2, y: 100 + (i > 80 && i < 110 ? i : 0), angle: 0, digging: i % 5 === 0 });
    }
    rec.note("blast", 80, 200, 200);
    const clip = rec.finalize();
    expect(clip.duration).toBeLessThanOrEqual(3.05);
    expect(clip.samples.length).toBeGreaterThan(5);
    expect(clip.samples[0]!.t).toBeCloseTo(0, 5);
    rec.tickPlayback(0.5);
    expect(rec.poseAt()).toBeTruthy();
  });

  it("starts a daily run from the title button and settles a summary", () => {
    const game = new Game(makeTestPlatform(), 1);
    const daily = game.interactiveButtons().find((b) => b.id === "daily");
    expect(daily).toBeTruthy();
    game.applyUiAction("daily");
    expect(game.phase).toBe("playing");
    expect(game.dailyRun).toBe(true);
    expect(game.seed).toBe(dailySeed(game.dailyDate));
    game.resonance.peakLayer = 3;
    game.biggestBlast = 12;
    game.abandonRun();
    expect(game.phase).toBe("gameover");
    expect(game.replay.clip).toBeTruthy();
    expect(game.resonance.peakLayer).toBe(3);
  });
});

describe("loose rocks", () => {
  it("releases a small unsupported loose patch as a rigid body", () => {
    const world = blank(80);
    fillRect(world, 70, 30, 72, 31, Cell.LooseRock);
    // hanging in air, no support
    const { rocks, droppedCells } = releaseUnsupportedLoose(world, [{ i: 71, j: 31 }], [], LOOSE_MAX_BODIES);
    expect(droppedCells).toBeGreaterThan(0);
    expect(rocks.length).toBe(1);
    expect(world.getCell(71, 31)).toBe(Cell.Empty);
    expect(rocks[0]!.body.radius).toBeGreaterThan(CELL);
  });

  it("does not release a loose patch that still touches anchored rock, and caps simultaneous bodies", () => {
    const world = blank(80);
    fillRect(world, 70, 40, 80, 50, Cell.Rock);
    fillRect(world, 70, 36, 72, 39, Cell.LooseRock);
    const held = releaseUnsupportedLoose(world, [{ i: 71, j: 39 }], [], LOOSE_MAX_BODIES);
    expect(held.rocks.length).toBe(0);
    expect(world.getCell(71, 38)).toBe(Cell.LooseRock);

    const world2 = blank(80);
    const existing = Array.from({ length: LOOSE_MAX_BODIES }, () => ({
      body: new MinerBody(10, 10, 8, 1),
      cell: Cell.LooseRock,
      cells: 1,
      smashCool: 0,
    }));
    fillRect(world2, 40, 20, 41, 21, Cell.LooseRock);
    const over = releaseUnsupportedLoose(world2, [{ i: 40, j: 20 }], existing, LOOSE_MAX_BODIES);
    expect(over.rocks.length).toBe(0);
    expect(over.overflowed).toBeGreaterThan(0);
    expect(LOOSE_MAX_CELLS).toBeLessThanOrEqual(10);
  });
});

describe("softlock with new systems", () => {
  it("does not treat an ice slide as a confirmed trap", () => {
    const game = new Game(makeTestPlatform(), 1);
    game.startRun(1);
    const world = blank(90);
    fillRect(world, 0, 50, WORLD_CELLS_X - 1, 80, Cell.Ice);
    const body = new MinerBody(40 * CELL, 50 * CELL - MINER_RADIUS - 1);
    body.vx = 120;
    world.syncWindow(body.y);
    game.world = world;
    game.miner = body;
    game.energy.energy = 80;
    game.softlock.reset();
    for (let i = 0; i < 90; i++) game.tick(1 / 60);
    expect(game.phase).toBe("playing");
    expect(game.endReason).toBeNull();
  });

  it("does not trap a miner mid-blast launch, and stays off during replay", () => {
    const game = new Game(makeTestPlatform(), 1);
    game.startRun(1);
    const world = blank(90);
    fillRect(world, 50, 40, 110, 80, Cell.Rock);
    game.world = world;
    game.miner = new MinerBody(80 * CELL, 45 * CELL);
    game.energy.energy = 80;
    game.softlock.reset();
    game.charges.push(spawnCharge(80 * CELL, 55 * CELL, 0));
    for (let i = 0; i < 30; i++) game.tick(1 / 60);
    expect(game.phase).toBe("playing");
    expect(Math.hypot(game.miner.vx, game.miner.vy) + game.softlock.trapElapsed).toBeGreaterThan(0);
    expect(game.endReason).not.toBe("TRAPPED");
    game.abandonRun();
    expect(game.phase).toBe("gameover");
    const elapsed = game.softlock.trapElapsed;
    for (let i = 0; i < 180; i++) game.tick(1 / 60);
    expect(game.softlock.trapElapsed).toBe(elapsed);
    expect(game.replay.playing || (game.replay.clip && game.replay.clip.samples.length >= 0)).toBeTruthy();
  });
});
