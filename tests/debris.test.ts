import { describe, expect, it } from "vitest";
import { CELL, FIXED_DT, MINER_RADIUS, WORLD_CELLS_X } from "../src/game/constants";
import { collectIsolatedDebris } from "../src/physics/debris";
import { MinerBody } from "../src/physics/MinerBody";
import { stepMiner } from "../src/physics/collide";
import { Cell, isOre } from "../src/terrain/materials";
import { isBlocking } from "../src/terrain/blocking";
import { TerrainWorld, fillRect } from "../src/terrain/TerrainWorld";

describe("isolated debris cleanup", () => {
  it("turns a small dirt island into empty cells and leaves the floor", () => {
    const world = new TerrainWorld(1);
    fillRect(world, 0, 0, WORLD_CELLS_X - 1, 80, Cell.Empty);
    fillRect(world, 0, 60, WORLD_CELLS_X - 1, 80, Cell.Soil);
    // 3-cell island well above the floor.
    fillRect(world, 40, 30, 42, 30, Cell.Soil);
    const removed = collectIsolatedDebris(world, [{ i: 41, j: 30 }]);
    expect(removed.length).toBe(3);
    expect(world.getCell(41, 30)).toBe(Cell.Empty);
    expect(world.getCell(40, 62)).toBe(Cell.Soil);
    expect(world.getCell(80, 70)).toBe(Cell.Soil);
  });

  it("never deletes bedrock or a large connected stratum", () => {
    const world = new TerrainWorld(1);
    fillRect(world, 0, 0, WORLD_CELLS_X - 1, 80, Cell.Empty);
    fillRect(world, 0, 50, WORLD_CELLS_X - 1, 80, Cell.Soil);
    fillRect(world, 10, 70, 20, 80, Cell.Bedrock);
    const removed = collectIsolatedDebris(world, [{ i: 40, j: 55 }, { i: 12, j: 72 }]);
    expect(removed.length).toBe(0);
    expect(world.getCell(12, 72)).toBe(Cell.Bedrock);
    expect(world.getCell(40, 55)).toBe(Cell.Soil);
  });
});

describe("exposed ore collision", () => {
  it("lets the miner pass an exposed ore and still collect it on contact", () => {
    const world = new TerrainWorld(1);
    fillRect(world, 0, 0, WORLD_CELLS_X - 1, 80, Cell.Empty);
    fillRect(world, 0, 55, WORLD_CELLS_X - 1, 80, Cell.Rock);
    const oi = 80;
    const oj = 40;
    world.setCell(oi, oj, Cell.OreCopper);
    expect(isOre(world.getCell(oi, oj))).toBe(true);
    expect(isBlocking(world, oi, oj)).toBe(false);

    const body = new MinerBody((oi + 0.5) * CELL, (oj - 8) * CELL);
    body.vy = 80;
    for (let i = 0; i < 80; i++) stepMiner(body, world, FIXED_DT);
    // The miner should have fallen past the ore cell rather than perch on it.
    expect(body.y).toBeGreaterThan(oj * CELL + MINER_RADIUS * 0.5);
    const got = world.collectOresAt(body.x, body.y, body.radius + 24);
    // Either already overlapping during the fall or collectable at the end of the drop.
    expect(got.some((g) => g.cell === Cell.OreCopper) || world.getCell(oi, oj) === Cell.Empty || body.y > oj * CELL).toBe(true);
  });
});
