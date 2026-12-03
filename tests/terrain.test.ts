import { describe, expect, it } from "vitest";
import { CELL, WORLD_CELLS_X, WORLD_CHUNKS_X, CHUNK_SIZE } from "../src/game/constants";
import { generateCell, surfaceCell } from "../src/terrain/generate";
import { Cell, isOre, isSolid, isDiggable } from "../src/terrain/materials";
import { TerrainWorld, fillRect } from "../src/terrain/TerrainWorld";
import { digAt, pointInDigSector } from "../src/mining/DigSystem";
import { EnergySystem } from "../src/mining/EnergySystem";
import { MinerBody } from "../src/physics/MinerBody";

const SEED = 0x51a77e11;

describe("terrain generation", () => {
  it("is deterministic for a given seed", () => {
    for (const [i, j] of [
      [20, 40],
      [80, 200],
      [40, 800],
      [100, 4000],
    ]) {
      expect(generateCell(i, j, SEED)).toBe(generateCell(i, j, SEED));
    }
  });

  it("changes when the seed changes (not a constant fill)", () => {
    let differ = 0;
    for (let i = 10; i < 140; i += 3) {
      for (let j = 80; j < 400; j += 11) {
        if (generateCell(i, j, SEED) !== generateCell(i, j, SEED + 99)) differ++;
      }
    }
    expect(differ).toBeGreaterThan(20);
  });

  it("wraps side columns instead of planting bedrock walls", () => {
    expect(isDiggable(Cell.Bedrock)).toBe(false);
    for (const j of [80, 200, 800, 4000]) {
      expect(generateCell(-1, j, SEED)).toBe(generateCell(WORLD_CELLS_X - 1, j, SEED));
      expect(generateCell(WORLD_CELLS_X, j, SEED)).toBe(generateCell(0, j, SEED));
      expect(generateCell(0, j, SEED)).not.toBe(Cell.Bedrock);
      expect(generateCell(WORLD_CELLS_X - 1, j, SEED)).not.toBe(Cell.Bedrock);
    }
  });

  it("is empty above the surface and solid or cave below it", () => {
    const i = 80;
    const s = surfaceCell(i, SEED);
    expect(generateCell(i, Math.floor(s) - 5, SEED)).toBe(Cell.Empty);
    let solid = 0;
    let empty = 0;
    let ore = 0;
    for (let j = Math.floor(s) + 8; j < Math.floor(s) + 800; j++) {
      const c = generateCell(i, j, SEED);
      if (isOre(c)) ore++;
      else if (isSolid(c)) solid++;
      else empty++;
    }
    expect(solid).toBeGreaterThan(100);
    expect(empty).toBeGreaterThan(5); // irregular caves
    expect(ore).toBeGreaterThan(0);
  });

  it("places ore veins somewhere in a vertical column range", () => {
    let ores = 0;
    const kinds = new Set<number>();
    for (let i = 8; i < WORLD_CELLS_X - 8; i += 2) {
      for (let j = 80; j < 2000; j += 2) {
        const c = generateCell(i, j, SEED);
        if (isOre(c)) {
          ores++;
          kinds.add(c);
        }
      }
    }
    expect(ores).toBeGreaterThan(30);
    expect(kinds.size).toBeGreaterThan(1);
  });

  it("can generate a deep chunk without depending on shallow ones", () => {
    const deep = generateCell(64, 12_000, SEED);
    expect([
      Cell.Empty,
      Cell.Soil,
      Cell.Clay,
      Cell.Rock,
      Cell.HardRock,
      Cell.OreCopper,
      Cell.OreSilver,
      Cell.OreGold,
      Cell.OreCrystal,
      Cell.Ice,
      Cell.Mud,
      Cell.LooseRock,
      Cell.LooseHardRock,
      Cell.OreExplosive,
      Cell.Brittle,
      Cell.Bounce,
      Cell.Sand,
      Cell.HotRock,
    ]).toContain(deep);
  });
});

describe("TerrainWorld chunks", () => {
  it("matches the raw generator for a freshly loaded cell", () => {
    const world = new TerrainWorld(SEED);
    world.syncWindow(400);
    expect(world.getCell(40, 90)).toBe(generateCell(40, 90, SEED));
    expect(world.getCell(-1, 10)).toBe(world.getCell(WORLD_CELLS_X - 1, 10));
    expect(world.getCell(WORLD_CELLS_X + 2, 10)).toBe(world.getCell(2, 10));
  });

  it("recycles far-away chunks so loaded count stays bounded", () => {
    const world = new TerrainWorld(SEED);
    world.syncWindow(200);
    const mid = world.loadedCount();
    expect(mid).toBe(WORLD_CHUNKS_X * (3 + 6 + 1));
    const firstCy = Math.floor(200 / CHUNK_SIZE);
    world.syncWindow(200 + CHUNK_SIZE * 20);
    const later = world.loadedCount();
    expect(later).toBe(mid);
    expect(world.wasEvicted(0, firstCy)).toBe(true);
    // Regenerating an evicted chunk is deterministic
    const before = generateCell(16, firstCy * 32 + 4, SEED);
    expect(world.getCell(16, firstCy * 32 + 4)).toBe(before);
  });

  it("carving and digging mutate the mask at cell (not body) granularity", () => {
    const world = new TerrainWorld(SEED);
    fillRect(world, 20, 40, 40, 60, Cell.Soil);
    const n = world.carveCircle(30 * CELL, 50 * CELL, 12);
    expect(n).toBeGreaterThan(4);
    expect(world.getCell(30, 50)).toBe(Cell.Empty);
    expect(world.getCell(20, 40)).toBe(Cell.Soil);
    expect(CELL).toBeLessThanOrEqual(4);
  });

  it("collects ore on contact and leaves bedrock alone", () => {
    const world = new TerrainWorld(SEED);
    fillRect(world, 10, 10, 20, 20, Cell.Soil);
    world.setCell(15, 15, Cell.OreGold);
    world.setCell(0, 15, Cell.Bedrock);
    const got = world.collectOresAt(15.5 * CELL, 15.5 * CELL, 8);
    expect(got.map((g) => g.cell)).toEqual([Cell.OreGold]);
    expect(got[0]!.x).toBeCloseTo(15.5 * CELL, 5);
    expect(got[0]!.y).toBeCloseTo(15.5 * CELL, 5);
    expect(world.getCell(15, 15)).toBe(Cell.Empty);
    expect(world.getCell(0, 15)).toBe(Cell.Bedrock);
    expect(world.getCell(WORLD_CELLS_X, 15)).toBe(Cell.Bedrock);
  });
});

describe("dig sector", () => {
  it("only erases cells inside the facing sector", () => {
    const world = new TerrainWorld(SEED);
    fillRect(world, 0, 0, 80, 80, Cell.Soil);
    const body = new MinerBody(40 * CELL, 40 * CELL);
    body.angle = 0; // facing down
    const energy = new EnergySystem(100);
    const below = digAt(world, body, energy, 40 * CELL, 40 * CELL + 40);
    expect(below.rejectedOutOfSector).toBe(false);
    expect(below.erased.length).toBeGreaterThan(0);

    const above = digAt(world, body, energy, 40 * CELL, 40 * CELL - 40);
    expect(above.rejectedOutOfSector).toBe(true);
    expect(above.erased.length).toBe(0);

    expect(pointInDigSector(40 * CELL, 40 * CELL + 30, body)).toBe(true);
    expect(pointInDigSector(40 * CELL, 40 * CELL - 30, body)).toBe(false);
  });

  it("rotating the body rotates the dig sector", () => {
    const body = new MinerBody(0, 0);
    body.angle = 0;
    expect(pointInDigSector(0, 50, body)).toBe(true);
    body.angle = Math.PI; // inverted, facing up
    expect(pointInDigSector(0, 50, body)).toBe(false);
    expect(pointInDigSector(0, -50, body)).toBe(true);
  });
});
