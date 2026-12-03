import {
  BRITTLE_DEBRIS_CHANCE,
  BRITTLE_DEBRIS_MAX,
  BRITTLE_DEBRIS_MAX_CELLS,
  BRITTLE_DEBRIS_PER_STROKE,
  CELL,
  BRITTLE_SHATTER_COST_SCALE,
  BRITTLE_SHATTER_MAX,
} from "../game/constants";
import { wrapCellX } from "../game/wrap";
import type { EnergySystem } from "../mining/EnergySystem";
import { Cell, isBrittle } from "../terrain/materials";
import type { TerrainWorld } from "../terrain/TerrainWorld";
import { stepMiner } from "./collide";
import { MinerBody } from "./MinerBody";
import type { LooseRock } from "./looseRocks";

function key(i: number, j: number): number {
  return ((j + 0x100000) << 12) | (wrapCellX(i) + 0x800);
}

function neighbors(i: number, j: number): [number, number][] {
  return [
    [i - 1, j],
    [i + 1, j],
    [i, j - 1],
    [i, j + 1],
  ];
}

/**
 * After a brittle dig, cheaply shatter a few neighboring brittle cells.
 * Stops if energy runs out. Does not exceed BRITTLE_SHATTER_MAX extras.
 */
export function shatterBrittle(
  world: TerrainWorld,
  energy: EnergySystem,
  seeds: { i: number; j: number; cell: number; x: number; y: number }[],
  maxExtra = BRITTLE_SHATTER_MAX,
): { i: number; j: number; cell: number; x: number; y: number }[] {
  const extra: { i: number; j: number; cell: number; x: number; y: number }[] = [];
  const queue = seeds.filter((s) => isBrittle(s.cell)).map((s) => ({ ...s, i: wrapCellX(s.i) }));
  const seen = new Set(seeds.map((s) => key(s.i, s.j)));
  let head = 0;
  while (head < queue.length && extra.length < maxExtra) {
    const cur = queue[head++]!;
    for (const [ni, nj] of neighbors(cur.i, cur.j)) {
      const i = wrapCellX(ni);
      const k = key(i, nj);
      if (seen.has(k)) continue;
      seen.add(k);
      const cell = world.getCell(i, nj);
      if (!isBrittle(cell)) continue;
      if (extra.length >= maxExtra) return extra;
      if (!energy.tryDigCell(cell, BRITTLE_SHATTER_COST_SCALE)) return extra;
      if (world.setCell(i, nj, Cell.Empty)) {
        const item = { i, j: nj, cell, x: (ni + 0.5) * CELL, y: (nj + 0.5) * CELL };
        extra.push(item);
        queue.push(item);
      }
    }
  }
  return extra;
}

function shardFromCell(x: number, y: number, i: number, j: number, cell: number): LooseRock {
  const radius = CELL * 1.05;
  const body = new MinerBody(x, y, radius, 0.22);
  body.vx = (hash01(i, j) - 0.5) * 28;
  body.vy = 12 + hash01(i + 3, j) * 18;
  return { body, cell, cells: 1, smashCool: 0 };
}

function hash01(i: number, j: number): number {
  let n = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Spawn tiny crystal shards from shattered brittle cells.
 * Uses a cap separate from loose rocks. If the cap is hit, extra shards vanish
 * immediately rather than queueing.
 */
export function spawnBrittleDebris(
  erased: { i: number; j: number; cell: number; x?: number; y?: number }[],
  existing: LooseRock[],
  cap = BRITTLE_DEBRIS_MAX,
): { shards: LooseRock[]; vanished: number } {
  const shards: LooseRock[] = [];
  let vanished = 0;
  let spawned = 0;
  for (const c of erased) {
    if (!isBrittle(c.cell)) continue;
    if (hash01(c.i, c.j + 17) >= BRITTLE_DEBRIS_CHANCE) continue;
    if (spawned >= BRITTLE_DEBRIS_PER_STROKE) break;
    spawned++;
    if (existing.length + shards.length >= cap) {
      vanished++;
      continue;
    }
    const x = c.x ?? (c.i + 0.5) * CELL;
    const y = c.y ?? (c.j + 0.5) * CELL;
    shards.push(shardFromCell(x, y, wrapCellX(c.i), c.j, c.cell));
  }
  void BRITTLE_DEBRIS_MAX_CELLS;
  return { shards, vanished };
}

export function stepBrittleShard(shard: LooseRock, world: TerrainWorld, dt: number): void {
  stepMiner(shard.body, world, dt);
}

export function pruneShards(shards: LooseRock[], worldY: number, limit = 700): LooseRock[] {
  return shards.filter((s) => Math.abs(s.body.y - worldY) < limit);
}
