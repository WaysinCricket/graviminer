import { describe, expect, it } from "vitest";
import {
  CELL,
  DIG_CENTER_RADIUS,
  ENERGY_GRACE,
  ENERGY_MAX,
  FIXED_DT,
  MINER_RADIUS,
  POSE_ASSIST_DONE_ANGLE,
  POSE_ASSIST_MAX_TIME,
  SOFTLOCK_TRAP_TIME,
  WORLD_CELLS_X,
} from "../src/game/constants";
import { Game } from "../src/game/Game";
import { EnergySystem } from "../src/mining/EnergySystem";
import {
  collectLaneStartCandidates,
  digFromBody,
  inForwardHalfPlane,
  laneAimPoint,
  laneChannel,
  pointInLaneChannel,
  queryLegalDig,
} from "../src/mining/DigSystem";
import { stepMiner } from "../src/physics/collide";
import { MinerBody } from "../src/physics/MinerBody";
import { PoseAssist } from "../src/physics/poseAssist";
import { SoftlockDetector } from "../src/game/SoftlockDetector";
import { makeTestPlatform } from "../src/platform/testPlatform";
import { Cell, digCost, oreEnergy } from "../src/terrain/materials";
import { TerrainWorld, fillRect } from "../src/terrain/TerrainWorld";
import { layoutDigButtons } from "../src/ui/layout";

function tickSeconds(game: Game, seconds: number, dt = 1 / 60): void {
  const n = Math.ceil(seconds / dt);
  for (let i = 0; i < n; i++) game.tick(dt);
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function solidWorld(jMax = 90): TerrainWorld {
  const world = new TerrainWorld(1);
  fillRect(world, 0, 0, WORLD_CELLS_X - 1, jMax, Cell.Bedrock);
  return world;
}

function blank(jMax = 90): TerrainWorld {
  const world = new TerrainWorld(1);
  fillRect(world, 0, 0, WORLD_CELLS_X - 1, jMax, Cell.Empty);
  return world;
}

function settleBody(body: MinerBody, world: TerrainWorld, steps = 360): void {
  world.syncWindow(body.y);
  for (let i = 0; i < steps; i++) stepMiner(body, world, FIXED_DT);
}

function invertedRoom(above: number, below: number = Cell.Bedrock): { world: TerrainWorld; body: MinerBody } {
  const world = solidWorld(90);
  const ci = 80;
  const cj = 40;
  fillRect(world, ci - 5, cj - 5, ci + 4, cj + 4, Cell.Empty);
  fillRect(world, ci - 5, cj - 12, ci + 4, cj - 6, above);
  fillRect(world, ci - 5, cj + 5, ci + 4, cj + 16, below);
  const x = (ci - 0.5) * CELL;
  const y = (cj - 0.5) * CELL;
  const body = new MinerBody(x, y);
  body.angle = Math.PI;
  settleBody(body, world, 400);
  body.angle = Math.PI;
  body.vx = 0;
  body.vy = 0;
  body.omega = 0;
  stepMiner(body, world, FIXED_DT);
  body.angle = Math.PI;
  return { world, body };
}

function install(game: Game, world: TerrainWorld, body: MinerBody, energy = ENERGY_MAX): void {
  world.syncWindow(body.y);
  game.world = world;
  game.miner = body;
  game.energy.energy = energy;
  game.energy.depletedTime = 0;
  game.softlock.reset();
  game.poseAssist.reset();
  game.phase = "playing";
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

describe("v0.9 center dig forward clip", () => {
  it("keeps the wide channel but rejects every sample behind a fully inverted miner", () => {
    const { world, body } = invertedRoom(Cell.Bedrock, Cell.Soil);
    body.angle = Math.PI;
    expect(body.facingY).toBeLessThan(0);

    const behindX = body.x;
    const behindY = body.y + MINER_RADIUS + CELL * 2;
    const aheadX = body.x;
    const aheadY = body.y - MINER_RADIUS - CELL * 2;
    const sideX = body.x + MINER_RADIUS + CELL;
    const sideY = body.y - CELL;

    expect(inForwardHalfPlane(behindX, behindY, body)).toBe(false);
    expect(pointInLaneChannel(behindX, behindY, body, 0)).toBe(false);
    expect(inForwardHalfPlane(aheadX, aheadY, body)).toBe(true);
    expect(inForwardHalfPlane(sideX, sideY, body)).toBe(true);

    const ch = laneChannel(body, 0);
    expect(ch.radius).toBe(DIG_CENTER_RADIUS);
    expect(ch.halfAngle).toBeCloseTo(Math.PI / 2, 10);

    const energy = new EnergySystem(1000);
    const before = energy.energy;
    const res = digFromBody(world, body, energy, 0, { maxCells: 40 });
    for (const c of res.erased) {
      expect(inForwardHalfPlane(c.x, c.y, body)).toBe(true);
      expect(pointInLaneChannel(c.x, c.y, body, 0)).toBe(true);
      expect(c.y).toBeLessThan(body.y);
    }
    const reachable = collectLaneStartCandidates(world, body, 0);
    for (const c of reachable) {
      expect(inForwardHalfPlane(c.x, c.y, body)).toBe(true);
      expect(c.y).toBeLessThan(body.y);
    }
    const q = queryLegalDig(world, body, energy);
    expect(q.laneCells[1]).toBe(
      reachable.filter((c) => digCost(c.cell) * 0.8 <= energy.energy).length,
    );
    const aim = laneAimPoint(world, body, 0);
    expect(inForwardHalfPlane(aim.x, aim.y, body)).toBe(true);
    expect(energy.energy).toBe(before - res.erased.reduce((s, c) => s + digCost(c.cell) * 0.8, 0));
  });

  it("still lets the upright center lane reach residual supports beside the body", () => {
    const { world, floorY, x } = openSoilFloor();
    const body = restOnFloor(world, x, floorY);
    body.angle = 0;
    const sideX = body.x + MINER_RADIUS + CELL;
    const sideY = body.y + CELL;
    expect(inForwardHalfPlane(sideX, sideY, body)).toBe(true);
    expect(pointInLaneChannel(sideX, sideY, body, 0)).toBe(true);
    const behindX = body.x;
    const behindY = body.y - MINER_RADIUS - CELL * 2;
    expect(inForwardHalfPlane(behindX, behindY, body)).toBe(false);
    expect(pointInLaneChannel(behindX, behindY, body, 0)).toBe(false);
  });
});

describe("v0.9 pose assist one-shot recovery", () => {
  it("allows only one attempt of at most 2 seconds and does not retry after a jam", () => {
    const { world, floorY, x } = openSoilFloor();
    const body = restOnFloor(world, x, floorY);
    body.angle = Math.PI;
    body.vx = 0;
    body.vy = 0;
    body.omega = 0;
    stepMiner(body, world, FIXED_DT);
    body.angle = Math.PI;
    const assist = new PoseAssist();

    for (let i = 0; i < Math.ceil(0.4 / FIXED_DT); i++) {
      body.grounded = true;
      body.icy = false;
      body.vx = 0;
      body.vy = 0;
      body.omega = 0;
      body.angle = Math.PI;
      assist.apply(body, FIXED_DT);
    }
    expect(assist.engaged).toBe(true);
    expect(assist.recovering).toBe(true);

    for (let i = 0; i < Math.ceil(POSE_ASSIST_MAX_TIME / FIXED_DT); i++) {
      body.grounded = true;
      body.icy = false;
      body.vx = 0;
      body.vy = 0;
      body.omega = 0;
      body.angle = Math.PI;
      assist.apply(body, FIXED_DT);
    }
    expect(assist.engaged).toBe(false);
    expect(assist.failed).toBe(true);
    expect(assist.attempted).toBe(true);
    expect(assist.attemptTime).toBeGreaterThanOrEqual(POSE_ASSIST_MAX_TIME);

    for (let i = 0; i < Math.ceil(1.2 / FIXED_DT); i++) {
      body.grounded = true;
      body.icy = false;
      body.vx = 0;
      body.vy = 0;
      body.omega = 0;
      body.angle = Math.PI;
      assist.apply(body, FIXED_DT);
    }
    expect(assist.engaged).toBe(false);
    expect(assist.failed).toBe(true);
    expect(assist.recovering).toBe(false);
  });

  it("rights an unjammed inverted miner on open soil within the 2s window", () => {
    const { world, floorY, x } = openSoilFloor();
    const body = restOnFloor(world, x, floorY);
    body.angle = Math.PI;
    body.vx = 0;
    body.vy = 0;
    body.omega = 0;
    stepMiner(body, world, FIXED_DT);
    body.angle = Math.PI;
    const assist = new PoseAssist();
    for (let i = 0; i < Math.ceil((0.4 + POSE_ASSIST_MAX_TIME) / FIXED_DT); i++) {
      stepMiner(body, world, FIXED_DT);
      assist.apply(body, FIXED_DT);
    }
    expect(assist.failed).toBe(false);
    expect(Math.abs(wrapAngle(body.angle))).toBeLessThan(POSE_ASSIST_DONE_ANGLE + 0.15);
  });

  it("ends the run after a failed recovery when escape is impossible", () => {
    const game = new Game(makeTestPlatform(), 1);
    game.startRun(1);
    const { world, body } = invertedRoom(Cell.Bedrock, Cell.Bedrock);
    install(game, world, body, 80);
    expect(queryLegalDig(world, body, game.energy).hasLegal).toBe(false);

    const frame = 1 / 60;
    const budget = 0.4 + POSE_ASSIST_MAX_TIME + 0.05;
    for (let i = 0; i < Math.ceil(budget / frame); i++) {
      game.tick(frame);
      // Jam the pose so the one-shot attempt cannot right the body.
      game.miner.angle = Math.PI;
      game.miner.omega = 0;
      game.miner.vx = 0;
      game.miner.vy = 0;
    }
    expect(game.poseAssist.failed).toBe(true);
    expect(game.phase).toBe("playing");

    tickSeconds(game, SOFTLOCK_TRAP_TIME + 0.5);
    expect(game.phase).toBe("gameover");
    expect(game.endReason).toBe("TRAPPED");
  });
});

describe("v0.9 softlock progress and fail conditions", () => {
  it("does not treat in-place spin, slight oscillation, or wasted digging as progress", () => {
    const { world, body } = invertedRoom(Cell.Bedrock, Cell.Bedrock);
    const energy = new EnergySystem(ENERGY_MAX, 80);
    const det = new SoftlockDetector();
    const homeX = body.x;
    const homeY = body.y;
    body.vx = 0;
    body.vy = 0;
    body.omega = 2.2;
    let t = 0;
    const dt = 1 / 60;
    let action = "none";
    while (t < SOFTLOCK_TRAP_TIME + 0.4) {
      body.x = homeX + Math.sin(t * 9) * 4;
      body.y = homeY + Math.cos(t * 11) * 3;
      body.angle += 0.4 * dt;
      body.omega = 2.2;
      body.vx = 0;
      body.vy = 0;
      action = det.update(
        {
          body,
          world,
          energy,
          attempting: true,
          dug: true,
          score: 0,
          assisting: false,
          recovering: false,
        },
        dt,
        true,
      );
      t += dt;
      if (action === "trapped") break;
    }
    expect(action).toBe("trapped");
    expect(t).toBeLessThanOrEqual(SOFTLOCK_TRAP_TIME + 0.5);
  });

  it("does not let continuous wasted digging block settlement in a live run", () => {
    const game = new Game(makeTestPlatform(), 1);
    game.startRun(1);
    const { world, body } = invertedRoom(Cell.Bedrock, Cell.Bedrock);
    install(game, world, body, 80);
    const [, forward] = layoutDigButtons(game.viewHeight, game.safeView);
    game.handlePointer(1, "down", forward!.x + forward!.w / 2, forward!.y + forward!.h / 2);
    expect(game.heldForward).toBe(true);

    const frame = 1 / 60;
    const homeX = game.miner.x;
    const homeY = game.miner.y;
    const limit = 0.4 + POSE_ASSIST_MAX_TIME + SOFTLOCK_TRAP_TIME + 1.2;
    for (let i = 0; i < Math.ceil(limit / frame); i++) {
      game.tick(frame);
      game.miner.x = homeX + Math.sin(i * 0.3) * 3;
      game.miner.y = homeY + Math.cos(i * 0.25) * 2;
      game.miner.vx = 0;
      game.miner.vy = 0;
      game.miner.omega = 1.6;
      if (game.phase === "gameover") break;
    }
    expect(game.phase).toBe("gameover");
    expect(game.endReason).toBe("TRAPPED");
  });

  it("does not false-death a miner resting on the spawn platform", () => {
    const game = new Game(makeTestPlatform(), 21);
    game.startRun(21);
    tickSeconds(game, 8);
    expect(game.phase).toBe("playing");
    expect(game.softlock.trapArmed).toBe(false);
    expect(game.softlock.promptVisible).toBe(false);
    expect(game.endReason).toBeNull();
    expect(game.energy.energy).toBe(ENERGY_MAX);
  });

  it("settles energy depletion after the grace window", () => {
    const game = new Game(makeTestPlatform(), 99);
    game.startRun(99);
    game.energy.energy = 0;
    tickSeconds(game, ENERGY_GRACE - 0.3);
    expect(game.phase).toBe("playing");
    tickSeconds(game, 0.8);
    expect(game.phase).toBe("gameover");
    expect(game.endReason).toBe("ENERGY_DEPLETED");
  });

  it("settles an explicit abandon as ABANDONED", () => {
    const game = new Game(makeTestPlatform(), 7);
    game.startRun(7);
    game.pause();
    game.applyUiAction("abandon");
    expect(game.phase).toBe("gameover");
    expect(game.endReason).toBe("ABANDONED");
  });
});

describe("v0.9 local energy debug stats", () => {
  it("keeps ENERGY_MAX at 200 and records spend, income, duration, and death reason", () => {
    expect(ENERGY_MAX).toBe(200);
    const game = new Game(makeTestPlatform(), 11);
    game.startRun(11);
    const before = game.energy.energy;
    const spent = game.energy.spend(12.5);
    expect(spent.paid).toBe(true);
    const offered = oreEnergy(Cell.OreCopper);
    game.energy.collectOre(Cell.OreCopper);
    tickSeconds(game, 1.25);
    game.abandonRun();
    const stats = game.lastRunStats;
    expect(stats).toBeTruthy();
    expect(stats!.endReason).toBe("ABANDONED");
    expect(stats!.energySpent).toBeCloseTo(12.5, 8);
    expect(stats!.energyGained).toBeCloseTo(offered, 8);
    expect(stats!.duration).toBeGreaterThan(1);
    expect(stats!.duration).toBeLessThan(2);
    expect(game.energy.max).toBe(200);
    expect(before).toBe(200);
    expect(game.debugRunStats().endReason).toBe("ABANDONED");
  });

  it("counts capped overflow separately when ore would exceed the tank", () => {
    const e = new EnergySystem(ENERGY_MAX, ENERGY_MAX);
    const offered = oreEnergy(Cell.OreGold);
    e.collectOre(Cell.OreGold);
    expect(e.energy).toBe(ENERGY_MAX);
    expect(e.gained).toBe(0);
    expect(e.capped).toBeCloseTo(offered, 8);
  });
});
