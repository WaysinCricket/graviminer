import { describe, expect, it } from "vitest";
import {
  CELL,
  DIG_CENTER_COST_SCALE,
  DIG_CENTER_RADIUS,
  DIG_CELLS_PER_SECOND,
  DIG_TUNNEL_RADIUS,
  FIXED_DT,
  MAX_SPIN,
  MINER_RADIUS,
  POSE_ASSIST_INVERT_ANGLE,
  SPAWN_HALF_WIDTH,
  WORLD_CELLS_X,
  WORLD_WIDTH,
} from "../src/game/constants";
import { Game } from "../src/game/Game";
import { EnergySystem } from "../src/mining/EnergySystem";
import {
  collectLaneStartCandidates,
  digFromBody,
  laneChannel,
  laneCostScale,
  laneRadius,
  pointInLaneChannel,
  queryLegalDig,
} from "../src/mining/DigSystem";
import { stepMiner } from "../src/physics/collide";
import { MinerBody } from "../src/physics/MinerBody";
import { PoseAssist, uprightError } from "../src/physics/poseAssist";
import { makeTestPlatform } from "../src/platform/testPlatform";
import { Cell, digCost } from "../src/terrain/materials";
import { applySpawnPlatform, spawnMinerX, spawnPlatformBounds } from "../src/terrain/spawn";
import { TerrainWorld, fillRect } from "../src/terrain/TerrainWorld";
import { layoutDigButtons } from "../src/ui/layout";

function tickSeconds(game: Game, seconds: number, dt = 1 / 60): void {
  const n = Math.ceil(seconds / dt);
  for (let i = 0; i < n; i++) game.tick(dt);
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function blank(jMax = 90): TerrainWorld {
  const world = new TerrainWorld(1);
  fillRect(world, 0, 0, WORLD_CELLS_X - 1, jMax, Cell.Empty);
  return world;
}

function openSoilFloor(floorJ = 50): { world: TerrainWorld; floorY: number; x: number } {
  const world = blank(floorJ + 40);
  fillRect(world, 20, floorJ, WORLD_CELLS_X - 21, floorJ + 30, Cell.Soil);
  const floorY = floorJ * CELL;
  const x = 80 * CELL;
  world.syncWindow(floorY);
  return { world, floorY, x };
}

function restOnFloor(world: TerrainWorld, x: number, floorY: number): MinerBody {
  const body = new MinerBody(x, floorY - MINER_RADIUS);
  body.angle = 0;
  body.vx = 0;
  body.vy = 0;
  body.omega = 0;
  for (let i = 0; i < 240; i++) stepMiner(body, world, FIXED_DT);
  body.vx = 0;
  body.vy = 0;
  body.omega = 0;
  stepMiner(body, world, FIXED_DT);
  return body;
}

describe("v0.7 constants", () => {
  it("uses the first-round feel numbers from the brief", () => {
    expect(DIG_CENTER_RADIUS).toBe(26);
    expect(DIG_CELLS_PER_SECOND).toBe(90);
    expect(MAX_SPIN).toBe(5);
    expect(DIG_CENTER_RADIUS).toBeGreaterThan(MINER_RADIUS);
    expect(DIG_CENTER_RADIUS * 2).toBeGreaterThan(MINER_RADIUS * 2 + CELL * 2);
    expect(laneRadius(0)).toBe(DIG_CENTER_RADIUS);
    expect(laneRadius(-1)).toBe(DIG_TUNNEL_RADIUS);
    expect(laneRadius(1)).toBe(DIG_TUNNEL_RADIUS);
    expect(laneCostScale(0)).toBe(DIG_CENTER_COST_SCALE);
    expect(laneCostScale(-1)).toBe(1);
  });
});

describe("safe spawn platform", () => {
  it("starts the miner at rest, facing down, on a flat clear pad", () => {
    const game = new Game(makeTestPlatform(), 21);
    game.startRun(21);
    expect(game.miner.angle).toBe(0);
    expect(game.miner.vx).toBe(0);
    expect(game.miner.vy).toBe(0);
    expect(game.miner.omega).toBe(0);
    expect(game.miner.x).toBeCloseTo(spawnMinerX(), 6);

    const { x0, x1, floorY } = spawnPlatformBounds(game.miner.x, game.seed);
    expect(x1 - x0).toBeGreaterThanOrEqual(SPAWN_HALF_WIDTH * 2 - CELL);
    expect(game.miner.y).toBeCloseTo(floorY - MINER_RADIUS, 6);

    const i0 = Math.floor(x0 / CELL);
    const i1 = Math.floor((x1 - 1) / CELL);
    const floorJ = Math.round(floorY / CELL);
    for (let i = i0; i <= i1; i++) {
      expect(game.world.getCell(i, floorJ - 1)).toBe(Cell.Empty);
      expect(game.world.getCell(i, floorJ)).toBe(Cell.Soil);
    }
    expect(queryLegalDig(game.world, game.miner, game.energy).hasLegal).toBe(true);
  });

  it("stays upright with no input across 100 random seeds", () => {
    const seeds: number[] = [];
    for (let i = 0; i < 100; i++) seeds.push((i * 0x9e3779b1 + 17) >>> 0 || 1);
    const flipped: number[] = [];
    const blocked: number[] = [];
    for (const seed of seeds) {
      const game = new Game(makeTestPlatform(), seed);
      game.startRun(seed);
      expect(game.miner.angle).toBe(0);
      expect(game.miner.vx).toBe(0);
      expect(game.miner.vy).toBe(0);
      expect(game.miner.omega).toBe(0);
      if (!queryLegalDig(game.world, game.miner, game.energy).hasLegal) blocked.push(seed);
      tickSeconds(game, 2.5);
      const a = Math.abs(wrapAngle(game.miner.angle));
      if (a > POSE_ASSIST_INVERT_ANGLE || a > Math.PI / 2) flipped.push(seed);
      expect(game.phase).toBe("playing");
      expect(game.endReason).toBeNull();
    }
    expect(blocked).toEqual([]);
    expect(flipped).toEqual([]);
  });

  it("applySpawnPlatform flattens a noisy surface without writing bedrock walls", () => {
    const seed = 0xc0ffee;
    const world = new TerrainWorld(seed);
    const x = WORLD_WIDTH * 0.5;
    const pose = applySpawnPlatform(world, seed, x);
    const bounds = spawnPlatformBounds(x, seed);
    expect(pose.floorY).toBe(bounds.floorY);
    const mid = Math.floor(x / CELL);
    expect(world.getCell(mid, Math.round(pose.floorY / CELL))).toBe(Cell.Soil);
    expect(world.getCell(0, Math.round(pose.floorY / CELL))).not.toBe(Cell.Bedrock);
  });
});

describe("pose assist", () => {
  it("treats exact 180° inversion as a well-defined error", () => {
    expect(Math.abs(uprightError(Math.PI, 1))).toBeCloseTo(Math.PI, 10);
    expect(Math.abs(uprightError(-Math.PI, -1))).toBeCloseTo(Math.PI, 10);
    expect(Math.sign(uprightError(Math.PI, 1))).toBe(1);
    expect(Math.sign(uprightError(Math.PI, -1))).toBe(-1);
    expect(uprightError(0.2, 1)).toBeCloseTo(0.2, 10);
  });

  it("applies torque only, never writing angle or position, and rights a 180° rest", () => {
    const { world, floorY, x } = openSoilFloor();
    const body = restOnFloor(world, x, floorY);
    body.angle = Math.PI;
    body.vx = 0;
    body.vy = 0;
    body.omega = 0;
    stepMiner(body, world, FIXED_DT);
    body.angle = Math.PI;
    expect(body.grounded).toBe(true);

    const assist = new PoseAssist();
    const x0 = body.x;
    const y0 = body.y;
    const a0 = body.angle;
    const w0 = body.omega;
    assist.apply(body, FIXED_DT);
    expect(body.x).toBe(x0);
    expect(body.y).toBe(y0);
    expect(body.angle).toBe(a0);
    // Still-time has not elapsed yet, so apply() must not touch omega either.
    expect(body.omega).toBe(w0);

    for (let i = 0; i < Math.ceil(0.4 / FIXED_DT); i++) {
      stepMiner(body, world, FIXED_DT);
      const ox = body.x;
      const oy = body.y;
      const oa = body.angle;
      assist.apply(body, FIXED_DT);
      expect(body.x).toBe(ox);
      expect(body.y).toBe(oy);
      expect(body.angle).toBe(oa);
    }
    expect(assist.engaged).toBe(true);
    expect(body.omega).not.toBe(0);

    for (let i = 0; i < Math.ceil(2.4 / FIXED_DT); i++) {
      stepMiner(body, world, FIXED_DT);
      assist.apply(body, FIXED_DT);
    }
    expect(Math.abs(wrapAngle(body.angle))).toBeLessThan(Math.PI / 2);
    expect(Math.abs(wrapAngle(body.angle))).toBeLessThan(Math.abs(wrapAngle(Math.PI)) - 0.4);
  });

  it("rights an inverted miner through the game loop, including start-at-180°", () => {
    const game = new Game(makeTestPlatform(), 1);
    game.startRun(1);
    const { world, floorY, x } = openSoilFloor();
    const body = restOnFloor(world, x, floorY);
    body.angle = Math.PI;
    body.vx = 0;
    body.vy = 0;
    body.omega = 0;
    world.syncWindow(body.y);
    game.world = world;
    game.miner = body;
    game.phase = "playing";
    game.poseAssist.reset();
    tickSeconds(game, 3.2);
    expect(game.phase).toBe("playing");
    expect(Math.abs(wrapAngle(game.miner.angle))).toBeLessThan(0.6);
  });

  it("does not engage on ice, while rolling, or for a brief pause", () => {
    const { world, floorY, x } = openSoilFloor();
    fillRect(world, 20, Math.round(floorY / CELL), WORLD_CELLS_X - 21, Math.round(floorY / CELL) + 8, Cell.Ice);
    const icy = restOnFloor(world, x, floorY);
    icy.angle = Math.PI;
    icy.vx = 0;
    icy.vy = 0;
    icy.omega = 0;
    stepMiner(icy, world, FIXED_DT);
    icy.angle = Math.PI;
    const iceAssist = new PoseAssist();
    for (let i = 0; i < Math.ceil(1.2 / FIXED_DT); i++) {
      stepMiner(icy, world, FIXED_DT);
      iceAssist.apply(icy, FIXED_DT);
    }
    expect(iceAssist.engaged).toBe(false);
    expect(icy.icy).toBe(true);

    const soil = openSoilFloor(60);
    const roller = restOnFloor(soil.world, soil.x, soil.floorY);
    roller.angle = Math.PI;
    roller.omega = 2.5;
    roller.grounded = true;
    roller.icy = false;
    const rollAssist = new PoseAssist();
    rollAssist.apply(roller, 0.5);
    expect(rollAssist.engaged).toBe(false);
    expect(roller.omega).toBeCloseTo(2.5, 8);
  });
});

describe("wide center channel", () => {
  it("lets the center button alone carve a channel wider than the miner", () => {
    const { world, floorY, x } = openSoilFloor(48);
    const body = restOnFloor(world, x, floorY);
    body.angle = 0;
    const energy = new EnergySystem(2000);
    const res = digFromBody(world, body, energy, 0, { maxCells: 80 });
    expect(res.erased.length).toBeGreaterThan(20);

    const probeJ = Math.floor((body.y + MINER_RADIUS + CELL * 3) / CELL);
    let iMin = Infinity;
    let iMax = -Infinity;
    for (const c of res.erased) {
      if (c.j === probeJ || c.j === probeJ + 1) {
        iMin = Math.min(iMin, c.i);
        iMax = Math.max(iMax, c.i);
      }
    }
    expect(iMax).toBeGreaterThan(iMin);
    const width = (iMax + 1 - iMin) * CELL;
    expect(width).toBeGreaterThan(MINER_RADIUS * 2);
    expect(width).toBeGreaterThanOrEqual(DIG_CENTER_RADIUS * 2 - CELL * 2);

    for (const c of res.erased) {
      expect(pointInLaneChannel(c.x, c.y, body, 0)).toBe(true);
    }
  });

  it("clears residual supports on both sides of the body before far soil", () => {
    const world = blank(90);
    const mx = 80 * CELL;
    const my = 40 * CELL;
    fillRect(world, 60, 40, 100, 80, Cell.Soil);
    fillRect(world, 76, 36, 84, 42, Cell.Empty);
    const body = new MinerBody(mx, my);
    body.angle = 0;
    const energy = new EnergySystem(1000);
    const res = digFromBody(world, body, energy, 0, { maxCells: 16 });
    expect(res.erased.length).toBeGreaterThan(0);
    const farJ = Math.floor((my + MINER_RADIUS + 40) / CELL);
    expect(res.erased.every((c) => c.j < farJ)).toBe(true);
    const left = res.erased.filter((c) => c.x < mx - MINER_RADIUS * 0.4);
    const right = res.erased.filter((c) => c.x > mx + MINER_RADIUS * 0.4);
    expect(left.length).toBeGreaterThan(0);
    expect(right.length).toBeGreaterThan(0);
  });

  it("charges the center lane a modest scaled cost, not a new material table", () => {
    const soil = digCost(Cell.Soil) * DIG_CENTER_COST_SCALE;
    const energy = new EnergySystem(100);
    const { world, floorY, x } = openSoilFloor();
    const body = restOnFloor(world, x, floorY);
    const before = energy.energy;
    const res = digFromBody(world, body, energy, 0, { maxCells: 1 });
    expect(res.erased.length).toBe(1);
    expect(before - energy.energy).toBeCloseTo(soil, 8);
  });
});

describe("center button independent digging in the game loop", () => {
  it("holds only 前挖 and carves a passable downward channel", () => {
    const game = new Game(makeTestPlatform(), 21);
    game.startRun(21);
    const [, forward] = layoutDigButtons(game.viewHeight, game.safeView);
    game.handlePointer(1, "down", forward!.x + forward!.w / 2, forward!.y + forward!.h / 2);
    expect(game.heldForward).toBe(true);
    expect(game.heldLeft).toBe(false);
    expect(game.heldRight).toBe(false);
    const floorY = spawnPlatformBounds(game.miner.x, game.seed).floorY;
    tickSeconds(game, 1.6);
    expect(game.heldForward).toBe(true);
    // Measure a shaft row below the original floor, not the rounded digging
    // tip which is naturally narrower than the channel.
    const probeY = floorY + MINER_RADIUS + CELL * 2;
    const j = Math.floor(probeY / CELL);
    let iMin = Infinity;
    let iMax = -Infinity;
    const i0 = Math.floor((game.miner.x - 80) / CELL);
    const i1 = Math.floor((game.miner.x + 80) / CELL);
    for (let i = i0; i <= i1; i++) {
      if (game.world.getCell(i, j) === Cell.Empty) {
        iMin = Math.min(iMin, i);
        iMax = Math.max(iMax, i);
      }
    }
    expect(iMax).toBeGreaterThan(iMin);
    const width = (iMax + 1 - iMin) * CELL;
    expect(width).toBeGreaterThan(MINER_RADIUS * 2);
  });
});

describe("single-finger lane switch", () => {
  it("slides from 前挖 to 左挖 without a second finger, and keeps a shared budget", () => {
    const game = new Game(makeTestPlatform(), 21);
    game.startRun(21);
    const [left, forward, right] = layoutDigButtons(game.viewHeight, game.safeView);
    const fx = forward!.x + forward!.w / 2;
    const fy = forward!.y + forward!.h / 2;
    game.handlePointer(4, "down", fx, fy);
    expect(game.pointers.get(4)?.role).toBe("dig-forward");
    expect(game.heldForward).toBe(true);

    tickSeconds(game, 0.25);
    const budgetWhileForward = game["digBudget"] as number;
    expect(budgetWhileForward).toBeGreaterThanOrEqual(0);

    game.handlePointer(4, "move", left!.x + left!.w / 2, left!.y + left!.h / 2);
    expect(game.pointers.get(4)?.role).toBe("dig-left");
    expect(game.heldLeft).toBe(true);
    expect(game.heldForward).toBe(false);
    expect(game.heldRight).toBe(false);
    expect(game.pointers.size).toBe(1);
    const budgetAfterSwitch = game["digBudget"] as number;
    expect(budgetAfterSwitch).toBeLessThanOrEqual(budgetWhileForward + DIG_CELLS_PER_SECOND * (1 / 60) + 1e-6);

    // A move that leaves the row does not drop the hold or become a swipe.
    game.handlePointer(4, "move", 10, 10);
    expect(game.pointers.get(4)?.role).toBe("dig-left");
    expect(game.heldLeft).toBe(true);
    expect(game.pointerDown).toBe(false);
    void right;
  });

  it("can sweep left-to-right across all three buttons with one pointer id", () => {
    const game = new Game(makeTestPlatform(), 8);
    game.startRun(8);
    const [left, forward, right] = layoutDigButtons(game.viewHeight, game.safeView);
    const y = left!.y + 20;
    game.handlePointer(2, "down", left!.x + 8, y);
    expect(game.heldLeft).toBe(true);
    game.handlePointer(2, "move", forward!.x + 8, y);
    expect(game.heldForward).toBe(true);
    expect(game.heldLeft).toBe(false);
    game.handlePointer(2, "move", right!.x + 8, y);
    expect(game.heldRight).toBe(true);
    expect(game.heldForward).toBe(false);
    expect(game.pointers.size).toBe(1);
  });
});

describe("dig geometry consistency", () => {
  it("uses the same lane channel for carving, query, and the visual path", () => {
    const { world, floorY, x } = openSoilFloor();
    const body = restOnFloor(world, x, floorY);
    body.angle = 0;
    const energy = new EnergySystem(500);
    const reachable = collectLaneStartCandidates(world, body, 0);
    expect(reachable.length).toBeGreaterThan(0);
    for (const c of reachable) {
      expect(pointInLaneChannel(c.x, c.y, body, 0)).toBe(true);
    }
    const q = queryLegalDig(world, body, energy);
    expect(q.hasLegal).toBe(true);
    expect(q.laneCells[1]).toBe(reachable.filter((c) => digCost(c.cell) * DIG_CENTER_COST_SCALE <= energy.energy).length);

    const ch = laneChannel(body, 0);
    expect(ch.radius).toBe(DIG_CENTER_RADIUS);
    // A cell at the side of the body, inside the stadium, is in the center channel.
    const sideX = body.x + MINER_RADIUS + CELL;
    const sideY = body.y + CELL;
    expect(pointInLaneChannel(sideX, sideY, body, 0)).toBe(true);
    // Far outside the radius is not.
    expect(pointInLaneChannel(body.x + DIG_CENTER_RADIUS + CELL * 4, body.y + MINER_RADIUS + 8, body, 0)).toBe(false);
  });
});
