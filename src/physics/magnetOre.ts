import { CELL, MAGNET_HOP_CAP, MAGNET_HOP_INTERVAL, MAGNET_RANGE, MINER_RADIUS } from "../game/constants";
import { unwrapWorldX, wrapCellX } from "../game/wrap";
import { isAirCell, isOreExposedAt } from "../terrain/blocking";
import { Cell, isOre } from "../terrain/materials";
import type { TerrainWorld } from "../terrain/TerrainWorld";

export interface MagnetClock {
  acc: number;
}

export function createMagnetClock(): MagnetClock {
  return { acc: 0 };
}

/**
 * Gently hop already-exposed, free ores one cell toward the miner.
 * Buried veins are ignored. Hopping stops at the collect radius so ores
 * never become physics bodies that would shove the miner.
 * Returns the number of cells that moved.
 */
export function attractExposedOre(
  world: TerrainWorld,
  minerX: number,
  minerY: number,
  strength: number,
  clock: MagnetClock,
  dt: number,
  range = MAGNET_RANGE,
): number {
  if (strength <= 0.05) return 0;
  clock.acc += dt * strength;
  if (clock.acc < MAGNET_HOP_INTERVAL) return 0;
  clock.acc -= MAGNET_HOP_INTERVAL;
  if (clock.acc > MAGNET_HOP_INTERVAL) clock.acc = MAGNET_HOP_INTERVAL;

  const stop = MINER_RADIUS + 2;
  const i0 = Math.floor((minerX - range) / CELL);
  const j0 = Math.floor((minerY - range) / CELL);
  const i1 = Math.floor((minerX + range) / CELL);
  const j1 = Math.floor((minerY + range) / CELL);
  const candidates: { i: number; j: number; cell: number; x: number; y: number; d: number }[] = [];

  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const ii = wrapCellX(i);
      if (!isOreExposedAt(world, ii, j)) continue;
      const cell = world.getCell(ii, j);
      if (!isOre(cell)) continue;
      const x = unwrapWorldX((i + 0.5) * CELL, minerX);
      const y = (j + 0.5) * CELL;
      const d = Math.hypot(x - minerX, y - minerY);
      if (d < stop || d > range) continue;
      candidates.push({ i: ii, j, cell, x, y, d });
    }
  }
  candidates.sort((a, b) => a.d - b.d);

  let moved = 0;
  const reserved = new Set<number>();
  const pack = (i: number, j: number) => ((j + 0x100000) << 12) | (wrapCellX(i) + 0x800);
  for (const c of candidates) {
    if (moved >= MAGNET_HOP_CAP) break;
    const dx = minerX - c.x;
    const dy = minerY - c.y;
    let ni = c.i;
    let nj = c.j;
    if (Math.abs(dx) >= Math.abs(dy)) ni += dx > 0 ? 1 : -1;
    else nj += dy > 0 ? 1 : -1;
    ni = wrapCellX(ni);
    const destX = unwrapWorldX((ni + 0.5) * CELL, minerX);
    const destY = (nj + 0.5) * CELL;
    if (Math.hypot(destX - minerX, destY - minerY) < stop) continue;
    if (!isAirCell(world.peekCell(ni, nj) ?? world.getCell(ni, nj))) continue;
    const rk = pack(ni, nj);
    if (reserved.has(rk)) continue;
    reserved.add(rk);
    if (!world.setCell(c.i, c.j, Cell.Empty)) continue;
    if (!world.setCell(ni, nj, c.cell)) {
      world.setCell(c.i, c.j, c.cell);
      continue;
    }
    moved++;
  }
  return moved;
}
