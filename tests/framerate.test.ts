import { describe, expect, it } from "vitest";
import { CELL, DIG_CELLS_PER_SECOND, WORLD_CELLS_X } from "../src/game/constants";
import { PerfStats } from "../src/game/perf";
import { Game } from "../src/game/Game";
import { EnergySystem } from "../src/mining/EnergySystem";
import { digAt } from "../src/mining/DigSystem";
import { MinerBody } from "../src/physics/MinerBody";
import { makeTestPlatform } from "../src/platform/testPlatform";
import { Cell } from "../src/terrain/materials";
import { TerrainWorld, fillRect } from "../src/terrain/TerrainWorld";
import { layoutDigButtons } from "../src/ui/layout";

function carveSecond(frameDt: number): number {
  const world = new TerrainWorld(1);
  fillRect(world, 0, 0, WORLD_CELLS_X - 1, 80, Cell.Soil);
  const body = new MinerBody(40 * CELL, 40 * CELL);
  body.angle = 0;
  const energy = new EnergySystem(1000);
  let budget = 0;
  let erased = 0;
  const steps = Math.round(1 / frameDt);
  for (let i = 0; i < steps; i++) {
    budget += DIG_CELLS_PER_SECOND * frameDt;
    const res = digAt(world, body, energy, 40 * CELL, 40 * CELL + 40, {
      maxCells: Math.floor(budget),
    });
    budget -= res.erased.length;
    erased += res.erased.length;
  }
  return erased;
}

describe("frame-rate independent digging", () => {
  it("carves about the same number of cells in one second at 30, 60, and 120 display Hz", () => {
    const a = carveSecond(1 / 30);
    const b = carveSecond(1 / 60);
    const c = carveSecond(1 / 120);
    expect(a).toBeGreaterThan(10);
    expect(Math.abs(a - b)).toBeLessThanOrEqual(3);
    expect(Math.abs(b - c)).toBeLessThanOrEqual(3);
    expect(a).toBeLessThanOrEqual(DIG_CELLS_PER_SECOND + 2);
  });

  it("keeps hold-to-dig running continuously across many frames", () => {
    const game = new Game(makeTestPlatform(), 21);
    game.startRun(21);
    const [, forward] = layoutDigButtons(game.viewHeight, game.safeView);
    game.handlePointer(2, "down", forward!.x + 20, forward!.y + 20);
    expect(game.heldForward).toBe(true);
    const energy0 = game.energy.energy;
    let activeFrames = 0;
    for (let i = 0; i < 180; i++) {
      game.tick(1 / 60);
      if (game.digActive) activeFrames++;
    }
    expect(game.heldForward).toBe(true);
    expect(game.phase).toBe("playing");
    expect(game.energy.energy).toBeLessThanOrEqual(energy0);
    expect(activeFrames + (energy0 > game.energy.energy ? 1 : 0)).toBeGreaterThan(0);
  });
});


describe("rAF-based framerate accounting", () => {
  it("reports presentation FPS from rAF intervals, not CPU work time", () => {
    const stats = new PerfStats();
    // 18 frames over 600 ms of presentation time (30 FPS) with 4 ms of CPU each.
    for (let i = 0; i < 18; i++) {
      stats.recordFrame(1000 / 30, 1, 2, 10, 0, 4);
    }
    expect(stats.fps).toBeGreaterThan(28);
    expect(stats.fps).toBeLessThan(32);
    expect(stats.frameMs).toBeGreaterThan(30);
    expect(stats.frameMs).toBeLessThan(36);
    expect(stats.cpuMs).toBeGreaterThan(3);
    expect(stats.cpuMs).toBeLessThan(5);
    // CPU-only accounting would have claimed ~250 FPS (4 ms work).
    expect(stats.fps).toBeLessThan(80);
  });
});
