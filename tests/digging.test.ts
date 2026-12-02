import { describe, expect, it } from "vitest";
import { CELL, DIG_BUDGET_IDLE_CAP, DIG_CELLS_PER_SECOND, MINER_RADIUS, WORLD_CELLS_X } from "../src/game/constants";
import { Game } from "../src/game/Game";
import { EnergySystem } from "../src/mining/EnergySystem";
import { digFromBody } from "../src/mining/DigSystem";
import { MinerBody } from "../src/physics/MinerBody";
import { makeTestPlatform } from "../src/platform/testPlatform";
import { Cell } from "../src/terrain/materials";
import { TerrainWorld, fillRect } from "../src/terrain/TerrainWorld";

function blank(jMax = 80): TerrainWorld {
  const world = new TerrainWorld(1);
  fillRect(world, 0, 0, WORLD_CELLS_X - 1, jMax, Cell.Empty);
  return world;
}

describe("close-range digging", () => {
  it("clears soil at the body edge and does not punch a default mid-air hole", () => {
    const world = blank(90);
    const mx = 80 * CELL;
    const my = 40 * CELL;
    // Near wall directly in front (down) of the miner, then a gap, then a far block.
    const nearJ = Math.floor((my + MINER_RADIUS + CELL) / CELL);
    fillRect(world, 70, nearJ, 90, nearJ + 2, Cell.Soil);
    const farJ = nearJ + 10;
    fillRect(world, 70, farJ, 90, farJ + 3, Cell.Soil);

    const body = new MinerBody(mx, my);
    body.angle = 0;
    const energy = new EnergySystem(1000);
    const res = digFromBody(world, body, energy, 0, { maxCells: 20 });
    expect(res.erased.length).toBeGreaterThan(0);
    const nearLeft = world.getCell(80, nearJ);
    const farLeft = world.getCell(80, farJ + 1);
    expect(nearLeft).toBe(Cell.Empty);
    expect(farLeft).toBe(Cell.Soil);
    for (const c of res.erased) {
      expect(c.j).toBeLessThan(farJ);
    }
  });

  it("makes left and right strokes change distinct sides of the terrain", () => {
    const world = blank(90);
    const mx = 80 * CELL;
    const my = 40 * CELL;
    fillRect(world, 60, 40, 100, 70, Cell.Soil);
    fillRect(world, 76, 36, 84, 42, Cell.Empty);

    const leftBody = new MinerBody(mx, my);
    leftBody.angle = 0;
    const rightBody = new MinerBody(mx, my);
    rightBody.angle = 0;
    const leftWorld = blank(90);
    fillRect(leftWorld, 60, 40, 100, 70, Cell.Soil);
    fillRect(leftWorld, 76, 36, 84, 42, Cell.Empty);
    const rightWorld = blank(90);
    fillRect(rightWorld, 60, 40, 100, 70, Cell.Soil);
    fillRect(rightWorld, 76, 36, 84, 42, Cell.Empty);

    const left = digFromBody(leftWorld, leftBody, new EnergySystem(1000), -1, { maxCells: 30 });
    const right = digFromBody(rightWorld, rightBody, new EnergySystem(1000), 1, { maxCells: 30 });
    expect(left.erased.length).toBeGreaterThan(5);
    expect(right.erased.length).toBeGreaterThan(5);
    const leftCx = left.erased.reduce((s, c) => s + c.x, 0) / left.erased.length;
    const rightCx = right.erased.reduce((s, c) => s + c.x, 0) / right.erased.length;
    expect(rightCx - leftCx).toBeGreaterThan(CELL * 2);
  });

  it("caps idle dig budget so a release cannot dump a huge burst", () => {
    const game = new Game(makeTestPlatform(), 21);
    game.startRun(21);
    for (let i = 0; i < 180; i++) game.tick(1 / 60);
    expect(game["digBudget"]).toBeLessThanOrEqual(DIG_BUDGET_IDLE_CAP + 1e-6);
    expect(game["digBudget"]).toBeLessThan(DIG_CELLS_PER_SECOND * 0.4);
  });
});
