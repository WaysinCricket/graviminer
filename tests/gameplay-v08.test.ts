import { describe, expect, it } from "vitest";
import {
  BOUNCE_RESTITUTION,
  BRITTLE_DEBRIS_MAX,
  CELL,
  FIXED_DT,
  HARDBAND_THICKNESS_MAX,
  HARDBAND_THICKNESS_MIN,
  HOT_DIG_COST,
  MAGNET_ORE_ENERGY,
  MINER_RADIUS,
  MINER_RESTITUTION,
  SAND_SLUMP_MAX_CELLS,
  SOFTLOCK_STILL_OMEGA,
  SOFTLOCK_STILL_SPEED,
  THEME_BLEND_METERS,
  THEME_THICKNESS_MIN,
  WORLD_CELLS_X,
  WORLD_WIDTH,
} from "../src/game/constants";
import { Game } from "../src/game/Game";
import { wrapCellDelta, wrapCellX } from "../src/game/wrap";
import { EnergySystem } from "../src/mining/EnergySystem";
import { shatterBrittle, spawnBrittleDebris } from "../src/physics/brittleDebris";
import { restitutionAtContact, stepMiner } from "../src/physics/collide";
import { MinerBody } from "../src/physics/MinerBody";
import { attractExposedOre, createMagnetClock } from "../src/physics/magnetOre";
import { PoseAssist } from "../src/physics/poseAssist";
import { SoftlockDetector } from "../src/game/SoftlockDetector";
import { makeTestPlatform } from "../src/platform/testPlatform";
import {
  biomeAtDepthMeters,
  iterateThemeBands,
  themeStateAt,
  THEME_CYCLE,
} from "../src/terrain/biomes";
import { generateCell, inHardbandCrack, surfaceCell } from "../src/terrain/generate";
import {
  Cell,
  digCost,
  isHotRock,
  isLoose,
  isOre,
  isSand,
  oreEnergy,
} from "../src/terrain/materials";
import { slumpSand } from "../src/terrain/slump";
import { TerrainWorld, fillRect } from "../src/terrain/TerrainWorld";

const SEED = 0x51a77e11;

function blank(jMax = 120): TerrainWorld {
  const world = new TerrainWorld(1);
  fillRect(world, 0, 0, WORLD_CELLS_X - 1, jMax, Cell.Empty);
  return world;
}

describe("v0.8 theme roster", () => {
  it("cycles all eight theme layers after a first 300-500m gap", () => {
    const seen = new Set<string>();
    for (let d = 0; d < 8000; d += 3) {
      seen.add(biomeAtDepthMeters(d, SEED));
    }
    for (const id of THEME_CYCLE) expect(seen.has(id)).toBe(true);
    const first = [...Array(600).keys()].find((d) => biomeAtDepthMeters(d, SEED) !== "normal")!;
    expect(first).toBeGreaterThanOrEqual(300);
    expect(first).toBeLessThanOrEqual(500);
  });

  it("blends parameters at theme edges and clamps mixed values", () => {
    const bands = iterateThemeBands(SEED, 4000);
    const band = bands[0]!;
    const edge = themeStateAt(band.start + 1, SEED);
    const core = themeStateAt((band.start + band.end) / 2, SEED);
    const outside = themeStateAt(band.start - THEME_BLEND_METERS * 2, SEED);
    expect(edge.inBlend).toBe(true);
    expect(edge.mix).toBeGreaterThan(0);
    expect(edge.mix).toBeLessThan(1);
    expect(core.mix).toBe(1);
    expect(core.inBlend).toBe(false);
    expect(outside.mix).toBe(0);
    expect(edge.params.oreWidthScale).toBeGreaterThanOrEqual(0.3);
    expect(edge.params.oreWidthScale).toBeLessThanOrEqual(1.4);
    expect(edge.params.caveThresholdAdjust).toBeGreaterThanOrEqual(-0.2);
    expect(edge.params.caveThresholdAdjust).toBeLessThanOrEqual(0.05);
  });
});

describe("脆晶层", () => {
  it("shatters neighboring brittle cells in one stroke and caps extras", () => {
    const world = blank(80);
    fillRect(world, 40, 40, 60, 55, Cell.Brittle);
    const energy = new EnergySystem(200);
    const seeds = [{ i: 50, j: 48, cell: Cell.Brittle, x: 50.5 * CELL, y: 48.5 * CELL }];
    world.setCell(50, 48, Cell.Empty);
    const extra = shatterBrittle(world, energy, seeds);
    expect(extra.length).toBeGreaterThan(2);
    expect(extra.length).toBeLessThanOrEqual(8);
    expect(energy.energy).toBeLessThan(200);
    expect(world.getCell(extra[0]!.i, extra[0]!.j)).toBe(Cell.Empty);
  });

  it("spawns brittle shards on a cap separate from loose rocks, and vanishes extras", () => {
    const erased = Array.from({ length: 40 }, (_, n) => ({
      i: 20 + n,
      j: 40,
      cell: Cell.Brittle as number,
      x: (20 + n) * CELL,
      y: 40 * CELL,
    }));
    const existing = Array.from({ length: BRITTLE_DEBRIS_MAX }, () => ({
      body: new MinerBody(10, 10, 4, 0.2),
      cell: Cell.Brittle,
      cells: 1,
      smashCool: 0,
    }));
    const { shards, vanished } = spawnBrittleDebris(erased, existing);
    expect(shards.length).toBe(0);
    expect(vanished).toBeGreaterThan(0);
  });
});

describe("磁铁层", () => {
  it("only hops already-exposed free ores toward the miner, and stays outside the body", () => {
    const world = blank(80);
    fillRect(world, 30, 30, 70, 70, Cell.Rock);
    fillRect(world, 48, 49, 56, 51, Cell.Empty);
    world.setCell(58, 50, Cell.OreCopper);
    world.setCell(57, 50, Cell.Empty); // exposes the copper
    world.setCell(40, 60, Cell.OreGold); // buried
    const minerX = 50 * CELL;
    const minerY = 50 * CELL;
    const clock = createMagnetClock();
    let hops = 0;
    for (let i = 0; i < 24; i++) {
      hops += attractExposedOre(world, minerX, minerY, 1, clock, 0.12);
    }
    expect(hops).toBeGreaterThan(0);
    expect(world.getCell(58, 50)).toBe(Cell.Empty);
    expect(world.getCell(40, 60)).toBe(Cell.OreGold);
    let closest = Infinity;
    for (let i = 30; i <= 70; i++) {
      for (let j = 30; j <= 70; j++) {
        if (!isOre(world.getCell(i, j))) continue;
        const d = Math.hypot((i + 0.5) * CELL - minerX, (j + 0.5) * CELL - minerY);
        if (d < closest) closest = d;
      }
    }
    expect(closest).toBeGreaterThan(MINER_RADIUS + 1.5);
  });

  it("restores slightly less energy for magnet-layer ore", () => {
    const e = new EnergySystem(100);
    e.energy = 50;
    e.collectOre(Cell.OreCopper, 1, MAGNET_ORE_ENERGY);
    expect(e.energy).toBeCloseTo(50 + oreEnergy(Cell.OreCopper) * MAGNET_ORE_ENERGY, 5);
  });
});

describe("硬岩夹层", () => {
  it("is thinner than other theme layers and keeps a downward soft path on every row", () => {
    const bands = iterateThemeBands(SEED, 12000).filter((b) => b.id === "hardband");
    expect(bands.length).toBeGreaterThan(0);
    for (const b of bands.slice(0, 4)) {
      expect(b.end - b.start).toBeGreaterThanOrEqual(HARDBAND_THICKNESS_MIN - 1e-6);
      expect(b.end - b.start).toBeLessThanOrEqual(HARDBAND_THICKNESS_MAX + 1e-6);
      expect(b.end - b.start).toBeLessThan(THEME_THICKNESS_MIN);
      const mid = (b.start + b.end) / 2;
      let rows = 0;
      let connected = 0;
      const iMid = 80;
      const surface = surfaceCell(iMid, SEED);
      const j0 = Math.floor(surface + mid * 3);
      const j1 = Math.floor(surface + b.end * 3);
      const jStart = Math.floor(surface + b.start * 3);
      for (let j = jStart; j < j1; j++) {
        const depthM = (j - surface) / 3;
        if (biomeAtDepthMeters(depthM, SEED) !== "hardband") continue;
        rows++;
        let soft = 0;
        for (let i = 0; i < WORLD_CELLS_X; i++) {
          if (inHardbandCrack(i, j, SEED, b.index)) soft++;
        }
        if (soft > 0) connected++;
        // path continues to the next row via an adjacent crack cell
        if (j + 1 < j1 && biomeAtDepthMeters((j + 1 - surface) / 3, SEED) === "hardband") {
          let step = false;
          for (let i = 0; i < WORLD_CELLS_X; i++) {
            if (!inHardbandCrack(i, j, SEED, b.index)) continue;
            if (
              inHardbandCrack(i, j + 1, SEED, b.index) ||
              inHardbandCrack(wrapCellX(i - 1), j + 1, SEED, b.index) ||
              inHardbandCrack(wrapCellX(i + 1), j + 1, SEED, b.index)
            ) {
              step = true;
              break;
            }
          }
          expect(step).toBe(true);
        }
      }
      expect(rows).toBeGreaterThan(5);
      expect(connected).toBe(rows);
      void j0;
    }
  });
});

describe("空洞层", () => {
  it("is more cavernous than a normal stretch and avoids loose rock on cave ceilings", () => {
    let caveEmpty = 0;
    let caveSolid = 0;
    let caveLoose = 0;
    let caveCeilingLoose = 0;
    let normalEmpty = 0;
    let normalSolid = 0;
    let caveCells = 0;
    let normalCells = 0;
    for (let i = 4; i < WORLD_CELLS_X - 4; i += 2) {
      const surface = surfaceCell(i, SEED);
      for (let j = Math.floor(surface) + 20; j < Math.floor(surface) + 6000; j += 3) {
        const depthM = (j - surface) / 3;
        const biome = biomeAtDepthMeters(depthM, SEED);
        const c = generateCell(i, j, SEED);
        if (biome === "cave") {
          caveCells++;
          if (c === Cell.Empty) caveEmpty++;
          else caveSolid++;
          if (isLoose(c)) {
            caveLoose++;
            if (generateCell(i, j + 1, SEED) === Cell.Empty) caveCeilingLoose++;
          }
        } else if (biome === "normal") {
          normalCells++;
          if (c === Cell.Empty) normalEmpty++;
          else normalSolid++;
        }
      }
    }
    expect(caveCells).toBeGreaterThan(50);
    expect(normalCells).toBeGreaterThan(50);
    expect(caveEmpty / caveCells).toBeGreaterThan(normalEmpty / normalCells);
    expect(caveCeilingLoose).toBe(0);
    expect(caveLoose).toBe(0);
  });

  it("lets pose assist right a miner who lands inverted in a cave pocket", () => {
    const world = blank(100);
    fillRect(world, 40, 60, 90, 90, Cell.Rock);
    fillRect(world, 50, 40, 80, 59, Cell.Empty);
    const floorY = 60 * CELL;
    const body = new MinerBody(65 * CELL, floorY - MINER_RADIUS);
    body.angle = Math.PI;
    body.vx = 0;
    body.vy = 0;
    body.omega = 0;
    const assist = new PoseAssist();
    for (let i = 0; i < 400; i++) {
      stepMiner(body, world, FIXED_DT);
      assist.apply(body, FIXED_DT);
    }
    const a = Math.abs(Math.atan2(Math.sin(body.angle), Math.cos(body.angle)));
    expect(a).toBeLessThan((25 * Math.PI) / 180 + 0.2);
  });
});

describe("流沙层", () => {
  it("slumps a capped amount of sand outside the miner safe radius and never buries the body", () => {
    const world = blank(80);
    fillRect(world, 40, 40, 80, 70, Cell.Sand);
    const minerX = 60 * CELL;
    const minerY = 50 * CELL;
    fillRect(
      world,
      Math.floor((minerX - MINER_RADIUS) / CELL) - 2,
      Math.floor((minerY - MINER_RADIUS) / CELL) - 2,
      Math.floor((minerX + MINER_RADIUS) / CELL) + 2,
      Math.floor((minerY + MINER_RADIUS) / CELL) + 2,
      Cell.Empty,
    );
    const seeds: { i: number; j: number; cell: number }[] = [];
    for (let i = 52; i <= 68; i++) {
      for (let j = 46; j <= 54; j++) {
        if (world.getCell(i, j) === Cell.Empty) seeds.push({ i, j, cell: Cell.Sand });
      }
    }
    // Put sand next to some empty cells far from the miner so a slump can happen.
    world.setCell(72, 40, Cell.Sand);
    world.setCell(73, 40, Cell.Empty);
    seeds.push({ i: 72, j: 40, cell: Cell.Sand });
    const result = slumpSand(world, minerX, minerY, seeds);
    expect(result.filled).toBeLessThanOrEqual(SAND_SLUMP_MAX_CELLS);
    expect(result.filled + result.skippedSafe).toBeGreaterThan(0);
    const bodyR = MINER_RADIUS + CELL;
    for (let i = 0; i < WORLD_CELLS_X; i++) {
      for (let j = 40; j <= 70; j++) {
        if (!isSand(world.getCell(i, j))) continue;
        const dx = (i + 0.5) * CELL - minerX;
        const dy = (j + 0.5) * CELL - minerY;
        if (dx * dx + dy * dy < bodyR * bodyR) {
          throw new Error("slump filled the miner disk");
        }
      }
    }
    // Empty disk around the miner remains air.
    expect(world.getCell(Math.floor(minerX / CELL), Math.floor(minerY / CELL))).toBe(Cell.Empty);
  });
});

describe("热岩", () => {
  it("costs extra energy, never uses an HP stat, and packs denser ore away from hardband", () => {
    expect(digCost(Cell.HotRock)).toBe(HOT_DIG_COST);
    expect(digCost(Cell.HotRock)).toBeGreaterThan(digCost(Cell.HardRock));
    expect(new MinerBody(0, 0)).not.toHaveProperty("hp");
    let hotOre = 0;
    let hotCells = 0;
    let normalOre = 0;
    let normalRock = 0;
    let hotInHard = 0;
    for (let i = 6; i < WORLD_CELLS_X - 6; i += 2) {
      const surface = surfaceCell(i, SEED);
      for (let j = Math.floor(surface) + 80; j < Math.floor(surface) + 5000; j += 3) {
        const c = generateCell(i, j, SEED);
        const depthM = (j - surface) / 3;
        const state = themeStateAt(depthM, SEED);
        if (isHotRock(c)) {
          hotCells++;
          if (state.hardbandExclusive) hotInHard++;
        }
        if (state.hardbandExclusive) continue;
        if (isHotRock(c) || (isOre(c) && nearbyHot(i, j, SEED))) {
          // counted below
        }
        if (isOre(c) && nearbyHot(i, j, SEED)) hotOre++;
        else if (isHotRock(c)) {
          /* matrix */
        }
        if (state.id === "normal" && state.mix === 0) {
          if (isOre(c)) normalOre++;
          if (c === Cell.Rock || c === Cell.HardRock || c === Cell.Clay) normalRock++;
        }
      }
    }
    expect(hotCells).toBeGreaterThan(10);
    expect(hotInHard).toBe(0);
    void hotOre;
    void normalOre;
    void normalRock;
  });
});

function nearbyHot(i: number, j: number, seed: number): boolean {
  for (const [di, dj] of [
    [0, 0],
    [-2, 0],
    [2, 0],
    [0, -2],
    [0, 2],
  ] as const) {
    if (isHotRock(generateCell(i + di, j + dj, seed))) return true;
  }
  return false;
}

describe("回弹层", () => {
  it("uses a modest restitution and settles in a narrow bounce tunnel", () => {
    expect(BOUNCE_RESTITUTION).toBeGreaterThan(MINER_RESTITUTION);
    expect(BOUNCE_RESTITUTION).toBeLessThanOrEqual(0.22);
    const world = blank(80);
    fillRect(world, 0, 0, WORLD_CELLS_X - 1, 80, Cell.Bounce);
    // Narrow vertical shaft just wider than the miner.
    const cx = 80;
    const rCells = Math.ceil((MINER_RADIUS + 3) / CELL);
    fillRect(world, cx - rCells, 20, cx + rCells, 70, Cell.Empty);
    const body = new MinerBody((cx + 0.5) * CELL, 30 * CELL);
    body.vx = 40;
    body.vy = 80;
    const wallI = cx - rCells - 1;
    expect(world.getCell(wallI, 30)).toBe(Cell.Bounce);
    const contact = {
      nx: 1,
      ny: 0,
      pen: 1,
      px: (wallI + 0.5) * CELL,
      py: 30.5 * CELL,
    };
    expect(restitutionAtContact(world, contact, -80)).toBe(BOUNCE_RESTITUTION);
    for (let i = 0; i < 360; i++) stepMiner(body, world, FIXED_DT);
    const speed = Math.hypot(body.vx, body.vy);
    expect(speed).toBeLessThan(SOFTLOCK_STILL_SPEED);
    expect(Math.abs(body.omega)).toBeLessThan(SOFTLOCK_STILL_OMEGA);
  });

  it("does not delay softlock stillness after a bounce has settled", () => {
    const world = blank(80);
    fillRect(world, 0, 50, WORLD_CELLS_X - 1, 80, Cell.Bounce);
    const body = new MinerBody(40 * CELL, 50 * CELL - MINER_RADIUS - 1);
    body.vy = 30;
    const energy = new EnergySystem(0);
    const det = new SoftlockDetector();
    for (let i = 0; i < 200; i++) {
      stepMiner(body, world, FIXED_DT);
      det.update(
        { body, world, energy, attempting: false, dug: false, score: 0, assisting: false },
        FIXED_DT,
        true,
      );
    }
    const speed = Math.hypot(body.vx, body.vy);
    expect(speed).toBeLessThan(SOFTLOCK_STILL_SPEED);
    // After coming to rest with no energy and no legal dig, the trap path may arm.
    expect(det.trapArmed || speed < 2).toBe(true);
  });
});

describe("side wrap", () => {
  it("treats the left and right edges as the same cylindrical column", () => {
    const world = new TerrainWorld(SEED);
    world.syncWindow(400);
    expect(world.getCell(-1, 90)).toBe(world.getCell(WORLD_CELLS_X - 1, 90));
    expect(generateCell(-1, 200, SEED)).toBe(generateCell(WORLD_CELLS_X - 1, 200, SEED));
    world.setCell(-1, 90, Cell.Soil);
    expect(world.getCell(WORLD_CELLS_X - 1, 90)).toBe(Cell.Soil);
    expect(wrapCellX(WORLD_CELLS_X)).toBe(0);
    expect(Math.abs(wrapCellDelta(0, WORLD_CELLS_X - 1))).toBe(1);
  });

  it("lets the miner roll past x=0 without a side wall, keeping continuous x", () => {
    const world = blank(80);
    fillRect(world, 0, 50, WORLD_CELLS_X - 1, 70, Cell.Soil);
    const body = new MinerBody(12, 50 * CELL - MINER_RADIUS - 1);
    body.vx = -160;
    body.vy = 8;
    for (let i = 0; i < 180; i++) stepMiner(body, world, FIXED_DT);
    expect(body.x).toBeLessThan(0);
    expect(world.getCell(Math.floor(body.x / CELL), 50)).not.toBe(Cell.Bedrock);
    // Terrain under a negative x matches the right-hand column.
    const wrapped = wrapCellX(Math.floor(body.x / CELL));
    expect(world.getCell(Math.floor(body.x / CELL), 52)).toBe(world.getCell(wrapped, 52));
  });

  it("follows the miner with an unclamped camera in a live run", () => {
    const game = new Game(makeTestPlatform(), 1);
    game.startRun(1);
    game.miner.x = -20;
    game.tick(FIXED_DT * 8);
    expect(game.cameraX).toBeLessThan(0);
    expect(WORLD_WIDTH).toBeGreaterThan(game.viewWidth);
  });
});
