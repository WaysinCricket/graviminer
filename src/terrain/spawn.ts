import {
  CELL,
  MINER_RADIUS,
  SPAWN_CLEAR_ABOVE,
  SPAWN_FLOOR_DEPTH,
  SPAWN_HALF_WIDTH,
  WALL_CELLS,
  WORLD_CELLS_X,
  WORLD_WIDTH,
} from "../game/constants";
import { MinerBody } from "../physics/MinerBody";
import { surfaceWorldY } from "./generate";
import { Cell } from "./materials";
import type { TerrainWorld } from "./TerrainWorld";

export function spawnMinerX(): number {
  return WORLD_WIDTH * 0.5;
}

/** Cell-aligned floor top (y increases downward) at the spawn x. */
export function spawnFloorY(x: number, seed: number): number {
  return Math.round(surfaceWorldY(x, seed) / CELL) * CELL;
}

export interface SpawnPose {
  x: number;
  floorY: number;
}

/**
 * Carve a flat, wide, obstacle-free starting platform: open air above a
 * solid soil floor, no caves / ore / loose rock in the pad itself.
 * Returns the floor top and standing x used to place the miner.
 */
export function applySpawnPlatform(
  world: TerrainWorld,
  seed: number,
  x = spawnMinerX(),
): SpawnPose {
  const floorY = spawnFloorY(x, seed);
  const floorJ = Math.round(floorY / CELL);
  const iCenter = Math.floor(x / CELL);
  const iHalf = Math.round(SPAWN_HALF_WIDTH / CELL);
  const i0 = Math.max(WALL_CELLS, iCenter - iHalf);
  const i1 = Math.min(WORLD_CELLS_X - 1 - WALL_CELLS, iCenter + iHalf);
  const jClear0 = floorJ - Math.ceil(SPAWN_CLEAR_ABOVE / CELL);
  const jFloor1 = floorJ + Math.ceil(SPAWN_FLOOR_DEPTH / CELL) - 1;

  world.syncWindow(floorY + SPAWN_FLOOR_DEPTH * 0.5);

  for (let i = i0; i <= i1; i++) {
    for (let j = jClear0; j < floorJ; j++) {
      const cell = world.getCell(i, j);
      if (cell !== Cell.Bedrock && cell !== Cell.Empty) {
        world.setCell(i, j, Cell.Empty);
      }
    }
    for (let j = floorJ; j <= jFloor1; j++) {
      const cell = world.getCell(i, j);
      if (cell === Cell.Bedrock) continue;
      world.setCell(i, j, Cell.Soil);
    }
  }

  return { x, floorY };
}

/** Miner standing on the pad, facing down, fully at rest. */
export function placeMinerOnSpawn(x: number, floorY: number): MinerBody {
  const miner = new MinerBody(x, floorY - MINER_RADIUS);
  miner.angle = 0;
  miner.vx = 0;
  miner.vy = 0;
  miner.omega = 0;
  return miner;
}

/** Horizontal world extent of the solid spawn floor (inclusive cell edges). */
export function spawnPlatformBounds(x: number, seed: number): { x0: number; x1: number; floorY: number } {
  const floorY = spawnFloorY(x, seed);
  const iCenter = Math.floor(x / CELL);
  const iHalf = Math.round(SPAWN_HALF_WIDTH / CELL);
  const i0 = Math.max(WALL_CELLS, iCenter - iHalf);
  const i1 = Math.min(WORLD_CELLS_X - 1 - WALL_CELLS, iCenter + iHalf);
  return { x0: i0 * CELL, x1: (i1 + 1) * CELL, floorY };
}
