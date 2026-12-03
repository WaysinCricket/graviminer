import { CELL, MINER_RADIUS, SAND_SLUMP_MAX_CELLS, SAND_SLUMP_SAFE_RADIUS } from "../game/constants";
import { unwrapWorldX, wrapCellX } from "../game/wrap";
import { Cell, isSand } from "./materials";
import type { TerrainWorld } from "./TerrainWorld";

export interface SlumpResult {
  filled: number;
  skippedSafe: number;
}

/**
 * After a sand dig, let a few nearby empty cells refill from adjacent sand.
 * Never fills inside a safe radius around the miner, and never fills the
 * miner's disk, so the miner cannot be buried by a slump.
 */
export function slumpSand(
  world: TerrainWorld,
  minerX: number,
  minerY: number,
  seeds: { i: number; j: number; cell: number }[],
  maxCells = SAND_SLUMP_MAX_CELLS,
  safeRadius = SAND_SLUMP_SAFE_RADIUS,
): SlumpResult {
  const involved = seeds.some((s) => isSand(s.cell));
  if (!involved || maxCells <= 0) return { filled: 0, skippedSafe: 0 };

  const safe = Math.max(safeRadius, MINER_RADIUS + CELL * 3);
  const safe2 = safe * safe;
  const body2 = (MINER_RADIUS + CELL) * (MINER_RADIUS + CELL);
  const candidates: { i: number; j: number; score: number }[] = [];
  const seen = new Set<number>();
  const pack = (i: number, j: number) => ((j + 0x100000) << 12) | (wrapCellX(i) + 0x800);

  for (const s of seeds) {
    for (const [di, dj] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      const i = wrapCellX(s.i + di);
      const j = s.j + dj;
      const k = pack(i, j);
      if (seen.has(k)) continue;
      seen.add(k);
      if (world.getCell(i, j) !== Cell.Empty) continue;
      const x = unwrapWorldX((i + 0.5) * CELL, minerX);
      const y = (j + 0.5) * CELL;
      const dx = x - minerX;
      const dy = y - minerY;
      const d2 = dx * dx + dy * dy;
      if (d2 < body2) continue;
      let sandN = 0;
      if (isSand(world.getCell(i - 1, j))) sandN++;
      if (isSand(world.getCell(i + 1, j))) sandN++;
      if (isSand(world.getCell(i, j - 1))) sandN++;
      if (isSand(world.getCell(i, j + 1))) sandN++;
      if (sandN === 0) continue;
      // Prefer ceiling/side fill slightly above or beside the hole, not a plug under the miner.
      const score = sandN * 4 + (y < minerY ? 2 : 0) - Math.abs(dy) * 0.01;
      candidates.push({ i, j, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  let filled = 0;
  let skippedSafe = 0;
  for (const c of candidates) {
    if (filled >= maxCells) break;
    const x = unwrapWorldX((c.i + 0.5) * CELL, minerX);
    const y = (c.j + 0.5) * CELL;
    const dx = x - minerX;
    const dy = y - minerY;
    if (dx * dx + dy * dy < safe2) {
      skippedSafe++;
      continue;
    }
    if (world.setCell(c.i, c.j, Cell.Sand)) filled++;
  }
  return { filled, skippedSafe };
}
