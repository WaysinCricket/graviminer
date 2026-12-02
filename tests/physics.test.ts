import { describe, expect, it } from "vitest";
import { CELL, FIXED_DT, GRAVITY, MAX_SPEED, WORLD_CELLS_X } from "../src/game/constants";
import { MinerBody } from "../src/physics/MinerBody";
import { collideMiner, stepMiner } from "../src/physics/collide";
import { Cell } from "../src/terrain/materials";
import { TerrainWorld, fillRect } from "../src/terrain/TerrainWorld";

function floorWorld(floorJ = 40): TerrainWorld {
  const world = new TerrainWorld(1);
  // Clear a tall shaft, then lay a solid floor and walls already exist at sides.
  fillRect(world, 0, 0, WORLD_CELLS_X - 1, floorJ + 40, Cell.Empty);
  fillRect(world, 0, floorJ, WORLD_CELLS_X - 1, floorJ + 40, Cell.Rock);
  return world;
}

describe("MinerBody integration", () => {
  it("gains downward speed under gravity", () => {
    const b = new MinerBody(100, 0);
    const vy0 = b.vy;
    b.integrate(FIXED_DT, GRAVITY);
    expect(b.vy).toBeGreaterThan(vy0);
    expect(b.y).toBeGreaterThan(0);
  });

  it("clamps extreme speed to prevent terrain tunneling", () => {
    const b = new MinerBody(100, 0);
    b.vy = 20_000;
    b.integrate(FIXED_DT, 0);
    expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(MAX_SPEED + 1e-6);
    const moved = Math.hypot(b.x - 100, b.y - 0);
    expect(moved).toBeLessThan(CELL * 4);
  });
});

describe("terrain collision", () => {
  it("comes to rest on a flat floor without sinking through", () => {
    const floorJ = 50;
    const world = floorWorld(floorJ);
    const floorY = floorJ * CELL;
    const body = new MinerBody(80 * CELL, 10);
    body.vy = 0;
    for (let i = 0; i < 240; i++) {
      stepMiner(body, world, FIXED_DT);
    }
    const bottom = body.y + body.radius;
    expect(bottom).toBeLessThan(floorY + 3);
    expect(body.y).toBeGreaterThan(floorY - body.radius - 6);
    expect(Math.abs(body.vy)).toBeLessThan(25);
    expect(Number.isFinite(body.x)).toBe(true);
    expect(Number.isFinite(body.angle)).toBe(true);
  });

  it("does not tunnel through a floor at high speed", () => {
    const floorJ = 60;
    const world = floorWorld(floorJ);
    const floorY = floorJ * CELL;
    const body = new MinerBody(80 * CELL, 8);
    body.vy = MAX_SPEED;
    for (let i = 0; i < 80; i++) {
      stepMiner(body, world, FIXED_DT);
    }
    expect(body.y + body.radius).toBeLessThan(floorY + 8);
    expect(body.y).toBeLessThan(floorY + body.radius);
  });

  it("produces clockwise spin when sliding right on a floor (rolling)", () => {
    const floorJ = 50;
    const world = floorWorld(floorJ);
    const floorY = floorJ * CELL;
    const body = new MinerBody(80 * CELL, floorY - 16);
    body.vy = 40;
    body.vx = 220;
    body.omega = 0;
    let minOmega = 0;
    for (let i = 0; i < 80; i++) {
      stepMiner(body, world, FIXED_DT);
      if (body.omega < minOmega) minOmega = body.omega;
    }
    // Convention: rolling right ⇒ ω < 0 (clockwise in y-down).
    expect(minOmega).toBeLessThan(-0.2);
  });

  it("allows an inverted miner (angle ≈ π) without NaNs or ejection", () => {
    const floorJ = 50;
    const world = floorWorld(floorJ);
    const floorY = floorJ * CELL;
    const body = new MinerBody(80 * CELL, floorY - 20);
    body.angle = Math.PI;
    body.omega = 3;
    for (let i = 0; i < 160; i++) {
      stepMiner(body, world, FIXED_DT);
    }
    expect(Number.isFinite(body.x)).toBe(true);
    expect(Number.isFinite(body.y)).toBe(true);
    expect(Number.isFinite(body.angle)).toBe(true);
    expect(Number.isFinite(body.omega)).toBe(true);
    expect(body.y + body.radius).toBeLessThan(floorY + 6);
  });

  it("settles in a tight corridor without exploding", () => {
    const world = new TerrainWorld(1);
    fillRect(world, 0, 0, WORLD_CELLS_X - 1, 80, Cell.Rock);
    // A 40-wide, 40-tall room with a narrow well under it.
    fillRect(world, 70, 20, 90, 50, Cell.Empty);
    fillRect(world, 78, 50, 82, 70, Cell.Empty); // ~16 px well, miner is r=16
    const body = new MinerBody(80 * CELL, 30 * CELL);
    for (let i = 0; i < 300; i++) {
      stepMiner(body, world, FIXED_DT);
    }
    expect(Number.isFinite(body.x)).toBe(true);
    expect(Number.isFinite(body.y)).toBe(true);
    expect(Math.abs(body.vx)).toBeLessThan(80);
    expect(Math.hypot(body.vx, body.vy)).toBeLessThan(200);
    expect(body.y).toBeGreaterThan(20 * CELL);
    expect(body.y).toBeLessThan(80 * CELL);
  });

  it("pushes a buried center back into open space", () => {
    const world = new TerrainWorld(1);
    fillRect(world, 0, 0, WORLD_CELLS_X - 1, 80, Cell.Rock);
    fillRect(world, 60, 20, 90, 50, Cell.Empty);
    const body = new MinerBody(70 * CELL, 10 * CELL); // inside solid, above the room
    collideMiner(body, world, FIXED_DT);
    expect(world.isSolidWorld(body.x, body.y)).toBe(false);
    expect(Number.isFinite(body.x + body.y)).toBe(true);
  });
});
