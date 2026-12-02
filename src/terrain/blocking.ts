import { Cell, isOre, isSolid } from "./materials";
import type { TerrainWorld } from "./TerrainWorld";

/** True only for a known empty cell. Missing chunks are not treated as air. */
export function isAirCell(cell: number | undefined): boolean {
  return cell === Cell.Empty;
}

/**
 * Ore is exposed when a 4-neighbor is empty (open air).
 * Unloaded neighbors are not air, so a vein at a streaming edge stays buried.
 */
export function isOreExposedAt(world: TerrainWorld, i: number, j: number, peek = false): boolean {
  const cell = peek ? world.peekCell(i, j) : world.getCell(i, j);
  if (cell === undefined || !isOre(cell)) return false;
  const n = (di: number, dj: number) => (peek ? world.peekCell(i + di, j + dj) : world.getCell(i + di, j + dj));
  return isAirCell(n(-1, 0)) || isAirCell(n(1, 0)) || isAirCell(n(0, -1)) || isAirCell(n(0, 1));
}

/**
 * Collision occupancy. Exposed ore is a collectible, not a wall.
 * When peeking, a missing chunk is treated as solid so rendering will not
 * invent a cliff (and will not generate the chunk).
 */
export function isBlocking(world: TerrainWorld, i: number, j: number, peek = false): boolean {
  const cell = peek ? world.peekCell(i, j) : world.getCell(i, j);
  if (cell === undefined) return true;
  if (!isSolid(cell)) return false;
  if (isOre(cell) && isOreExposedAt(world, i, j, peek)) return false;
  return true;
}
