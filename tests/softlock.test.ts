import { describe, expect, it } from "vitest";
import {
  CELL,
  DIG_CENTER_COST_SCALE,
  ENERGY_GRACE,
  ENERGY_MAX,
  FIXED_DT,
  MINER_RADIUS,
  POSE_ASSIST_MAX_TIME,
  POSE_ASSIST_STILL_TIME,
  SOFTLOCK_CHECK_INTERVAL,
  SOFTLOCK_PROMPT_TIME,
  SOFTLOCK_STILL_SPEED,
  SOFTLOCK_TRAP_TIME,
  WORLD_CELLS_X,
} from "../src/game/constants";
import { Game } from "../src/game/Game";
import { EnergySystem } from "../src/mining/EnergySystem";
import { queryLegalDig } from "../src/mining/DigSystem";
import { stepMiner } from "../src/physics/collide";
import { MinerBody } from "../src/physics/MinerBody";
import { makeTestPlatform } from "../src/platform/testPlatform";
import { Cell, digCost } from "../src/terrain/materials";
import { TerrainWorld, fillRect } from "../src/terrain/TerrainWorld";

function solidWorld(jMax = 90): TerrainWorld {
  const world = new TerrainWorld(1);
  fillRect(world, 0, 0, WORLD_CELLS_X - 1, jMax, Cell.Bedrock);
  return world;
}

function settleBody(body: MinerBody, world: TerrainWorld, steps = 360): void {
  world.syncWindow(body.y);
  for (let i = 0; i < steps; i++) stepMiner(body, world, FIXED_DT);
}

function tickSeconds(game: Game, seconds: number, dt = 1 / 60): void {
  const n = Math.ceil(seconds / dt);
  for (let i = 0; i < n; i++) game.tick(dt);
}

function snapshotCells(world: TerrainWorld, body: MinerBody): number[] {
  const cells: number[] = [];
  const r = 120;
  world.forCellsInRect(body.x - r, body.y - r, body.x + r, body.y + r, (_i, _j, cell) => {
    cells.push(cell);
  });
  return cells;
}

/**
 * A tight bedrock room. Y increases downward, so a smaller j is above the miner.
 * `above` is painted on the ceiling (in an inverted miner's facing sector).
 */
function invertedRoom(above: number): { world: TerrainWorld; body: MinerBody } {
  const world = solidWorld(90);
  const ci = 80;
  const cj = 40;
  // 10×10 empty cells = 40 world units; miner diameter is 32.
  fillRect(world, ci - 5, cj - 5, ci + 4, cj + 4, Cell.Empty);
  fillRect(world, ci - 5, cj - 12, ci + 4, cj - 6, above);
  const x = (ci - 0.5) * CELL;
  const y = (cj - 0.5) * CELL;
  const body = new MinerBody(x, y);
  body.angle = Math.PI;
  settleBody(body, world, 400);
  body.angle = Math.PI;
  body.vx = 0;
  body.vy = 0;
  body.omega = 0;
  // One more collision pass so grounded reflects the rest pose.
  stepMiner(body, world, FIXED_DT);
  body.angle = Math.PI;
  return { world, body };
}

function shaftOnto(endCell: number): { world: TerrainWorld; body: MinerBody } {
  const world = solidWorld(90);
  const ci = 80;
  const floorJ = 52;
  fillRect(world, ci - 5, 20, ci + 5, floorJ - 1, Cell.Empty);
  fillRect(world, ci - 5, floorJ, ci + 5, 80, endCell === Cell.Bedrock ? Cell.Bedrock : endCell);
  const floorY = floorJ * CELL;
  const body = new MinerBody(ci * CELL, floorY - MINER_RADIUS - 1);
  body.angle = 0;
  settleBody(body, world, 400);
  body.vx = 0;
  body.vy = 0;
  body.omega = 0;
  stepMiner(body, world, FIXED_DT);
  return { world, body };
}

function install(game: Game, world: TerrainWorld, body: MinerBody, energy = ENERGY_MAX): void {
  world.syncWindow(body.y);
  game.world = world;
  game.miner = body;
  game.energy.energy = energy;
  game.energy.depletedTime = 0;
  game.softlock.reset();
  game.phase = "playing";
}

/** Let the game physics come to rest, then restart the softlock timers. */
function restThenArm(game: Game): void {
  // v0.9: a one-shot pose recovery (0.35s still + up to 2s attempt) pauses
  // the trap countdown, so wait for that window to finish first. The
  // PoseAssist episode is intentionally left spent so it cannot start again
  // and re-pause the trap.
  tickSeconds(game, POSE_ASSIST_STILL_TIME + POSE_ASSIST_MAX_TIME + 0.3);
  if (game.phase !== "playing") return;
  game.miner.vx = 0;
  game.miner.vy = 0;
  game.miner.omega = 0;
  game.softlock.reset();
}

describe("queryLegalDig (read-only)", () => {
  it("does not modify terrain or spend energy", () => {
    const { world, body } = invertedRoom(Cell.Soil);
    const energy = new EnergySystem(ENERGY_MAX, 40);
    const beforeEnergy = energy.energy;
    const before = snapshotCells(world, body);
    const q = queryLegalDig(world, body, energy);
    expect(q.hasLegal).toBe(true);
    expect(energy.energy).toBe(beforeEnergy);
    expect(snapshotCells(world, body)).toEqual(before);
  });
});

describe("SoftlockDetector", () => {
  it("ends a fully inverted miner when the facing sector has no legal dig", () => {
    const game = new Game(makeTestPlatform(), 1);
    game.startRun(1);
    const { world, body } = invertedRoom(Cell.Bedrock);
    install(game, world, body, 80);
    expect(queryLegalDig(world, body, game.energy).hasLegal).toBe(false);
    restThenArm(game);
    tickSeconds(game, SOFTLOCK_TRAP_TIME + 0.4);
    expect(game.phase).toBe("gameover");
    expect(game.endReason).toBe("TRAPPED");
  });

  it("does not treat inversion itself as a trap when upward soil is still reachable", () => {
    const game = new Game(makeTestPlatform(), 1);
    game.startRun(1);
    const { world, body } = invertedRoom(Cell.Soil);
    install(game, world, body, 80);
    expect(queryLegalDig(world, body, game.energy).hasLegal).toBe(true);
    restThenArm(game);
    tickSeconds(game, SOFTLOCK_TRAP_TIME + 1);
    expect(game.phase).toBe("playing");
    expect(game.softlock.trapArmed).toBe(false);
    expect(game.endReason).toBeNull();
  });

  it("does not trap a still miner in a narrow cave who can still dig ahead", () => {
    const game = new Game(makeTestPlatform(), 1);
    game.startRun(1);
    const { world, body } = shaftOnto(Cell.Soil);
    install(game, world, body, 80);
    expect(queryLegalDig(world, body, game.energy).hasLegal).toBe(true);
    restThenArm(game);
    tickSeconds(game, SOFTLOCK_TRAP_TIME + 1);
    expect(game.phase).toBe("playing");
    expect(game.endReason).toBeNull();
  });

  it("traps a still miner whose leftover energy cannot pay for any legal dig", () => {
    const game = new Game(makeTestPlatform(), 1);
    game.startRun(1);
    const { world, body } = shaftOnto(Cell.HardRock);
    const leftover = digCost(Cell.HardRock) * DIG_CENTER_COST_SCALE - 0.2;
    expect(leftover).toBeGreaterThan(0);
    install(game, world, body, leftover);
    expect(queryLegalDig(world, body, game.energy).hasLegal).toBe(false);
    expect(game.energy.energy).toBeGreaterThan(0);
    restThenArm(game);
    tickSeconds(game, SOFTLOCK_TRAP_TIME + 0.4);
    expect(game.phase).toBe("gameover");
    expect(game.endReason).toBe("TRAPPED");
  });

  it("does not treat a mid-air fall as a confirmed trap", () => {
    const game = new Game(makeTestPlatform(), 1);
    game.startRun(1);
    const world = solidWorld(400);
    const ci = 80;
    fillRect(world, ci - 8, 0, ci + 8, 360, Cell.Empty);
    const body = new MinerBody(ci * CELL, 40 * CELL);
    body.angle = 0;
    body.vy = 80;
    world.syncWindow(body.y);
    install(game, world, body, 80);
    expect(queryLegalDig(world, body, game.energy).hasLegal).toBe(false);
    tickSeconds(game, 0.7);
    expect(game.phase).toBe("playing");
    expect(game.endReason).toBeNull();
    expect(game.softlock.trapElapsed).toBe(0);
    expect(game.miner.vy).toBeGreaterThan(SOFTLOCK_STILL_SPEED);
  });

  it("does not flag a normal rest on the starting surface", () => {
    const game = new Game(makeTestPlatform(), 21);
    game.startRun(21);
    tickSeconds(game, 6);
    expect(game.phase).toBe("playing");
    expect(game.softlock.trapArmed).toBe(false);
    expect(game.softlock.promptVisible).toBe(false);
    expect(game.endReason).toBeNull();
    expect(game.energy.energy).toBe(ENERGY_MAX);
  });

  it("freezes the trap countdown while paused and resumes it afterward", () => {
    const game = new Game(makeTestPlatform(), 1);
    game.startRun(1);
    const { world, body } = invertedRoom(Cell.Bedrock);
    install(game, world, body, 80);
    restThenArm(game);
    tickSeconds(game, 1.5);
    expect(game.phase).toBe("playing");
    expect(game.softlock.trapArmed).toBe(true);
    const remaining = game.softlock.trapCountdown;
    expect(remaining).toBeGreaterThan(1);
    expect(remaining).toBeLessThan(SOFTLOCK_TRAP_TIME);

    game.pause();
    tickSeconds(game, 5);
    expect(game.phase).toBe("paused");
    expect(game.softlock.trapCountdown).toBeCloseTo(remaining, 3);

    game.resume();
    tickSeconds(game, 0.25);
    expect(game.phase).toBe("playing");
    expect(game.endReason).toBeNull();
    tickSeconds(game, remaining + 0.4);
    expect(game.phase).toBe("gameover");
    expect(game.endReason).toBe("TRAPPED");
  });

  it("queries legal digs about four times per second and not every physics step", () => {
    const game = new Game(makeTestPlatform(), 21);
    game.startRun(21);
    tickSeconds(game, 1);
    expect(game.softlock.queryCount).toBeGreaterThanOrEqual(4);
    expect(game.softlock.queryCount).toBeLessThanOrEqual(6);
    expect(game.softlock.queryCount).toBeLessThan(1 / SOFTLOCK_CHECK_INTERVAL + 3);
  });

  it("prompts after 8s of unsuccessful attempts and can abandon the run", () => {
    const game = new Game(makeTestPlatform(), 21);
    game.startRun(21);
    tickSeconds(game, 2.5);
    expect(game.phase).toBe("playing");
    const wx = game.miner.x;
    const wy = game.miner.y - 220;
    game.handlePointer(1, "down", wx - game.cameraX, wy - game.cameraY);
    tickSeconds(game, SOFTLOCK_PROMPT_TIME + 0.4);
    expect(game.phase).toBe("playing");
    expect(game.softlock.promptVisible).toBe(true);
    const ids = game.interactiveButtons().map((b) => b.id);
    expect(ids).toContain("abandon");
    expect(ids).toContain("softlock-dismiss");
    game.applyUiAction("abandon");
    expect(game.phase).toBe("gameover");
    expect(game.endReason).toBe("ABANDONED");
  });

  it("lets the pause menu end the run as ABANDONED", () => {
    const game = new Game(makeTestPlatform(), 7);
    game.startRun(7);
    game.pause();
    game.applyUiAction("abandon");
    expect(game.phase).toBe("gameover");
    expect(game.endReason).toBe("ABANDONED");
  });

  it("settles energy depletion as ENERGY_DEPLETED after the grace window", () => {
    const game = new Game(makeTestPlatform(), 99);
    game.startRun(99);
    game.energy.energy = 0;
    tickSeconds(game, ENERGY_GRACE - 0.3);
    expect(game.phase).toBe("playing");
    tickSeconds(game, 0.8);
    expect(game.phase).toBe("gameover");
    expect(game.endReason).toBe("ENERGY_DEPLETED");
  });
});
