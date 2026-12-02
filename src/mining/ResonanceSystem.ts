import { RESONANCE_DIG_SCALE, RESONANCE_MAX_LAYER, RESONANCE_RESET, RESONANCE_SCORE_MULT } from "../game/constants";
import { isDiggable, isOre } from "../terrain/materials";
import type { TerrainWorld } from "../terrain/TerrainWorld";

function cellKey(i: number, j: number): number {
  return ((j + 0x100000) << 12) | (i + 0x800);
}

/**
 * Combo layers for collecting connected ore of the same type.
 * Digging a different material, or a 1.5s gap, resets the stack.
 */
export class ResonanceSystem {
  layer = 0;
  peakLayer = 0;
  oreType = 0;
  timer = 0;
  lastX = 0;
  lastY = 0;
  private cluster = new Set<number>();

  reset(): void {
    this.layer = 0;
    this.oreType = 0;
    this.timer = 0;
    this.cluster.clear();
    // peakLayer is per-run; clear on a new run only via resetRun().
  }

  resetRun(): void {
    this.reset();
    this.peakLayer = 0;
    this.lastX = 0;
    this.lastY = 0;
  }

  get scoreMult(): number {
    return RESONANCE_SCORE_MULT[this.layer] ?? 1;
  }

  get digCostScale(): number {
    return RESONANCE_DIG_SCALE[this.layer] ?? 1;
  }

  tick(dt: number): void {
    if (this.layer <= 0) return;
    this.timer += dt;
    if (this.timer > RESONANCE_RESET) this.reset();
  }

  /**
   * Call before the cell is removed (or pass the type and coordinates).
   * Floods remaining same-type neighbors so later collects stay in-cluster.
   */
  collect(
    world: TerrainWorld,
    i: number,
    j: number,
    cell: number,
    x: number,
    y: number,
    batch: Set<number> = new Set(),
  ): number {
    if (!isOre(cell)) return 1;
    const key = cellKey(i, j);
    const sameCluster = this.layer > 0 && this.oreType === cell && this.cluster.has(key) && this.timer <= RESONANCE_RESET;
    if (sameCluster) {
      this.layer = Math.min(RESONANCE_MAX_LAYER, this.layer + 1);
    } else {
      this.layer = 1;
      this.oreType = cell;
      this.cluster = floodOre(world, i, j, cell, batch);
    }
    this.cluster.delete(key);
    this.timer = 0;
    this.lastX = x;
    this.lastY = y;
    if (this.layer > this.peakLayer) this.peakLayer = this.layer;
    return this.scoreMult;
  }

  /** Digging a different (non-ore) material breaks the chain. */
  noteDig(cell: number): void {
    if (this.layer <= 0) return;
    if (!isDiggable(cell)) return;
    this.reset();
  }
}

export function oreCellKey(i: number, j: number): number {
  return cellKey(i, j);
}

function floodOre(
  world: TerrainWorld,
  si: number,
  sj: number,
  kind: number,
  batch: Set<number> = new Set(),
): Set<number> {
  const out = new Set<number>();
  const stack = [{ i: si, j: sj }];
  out.add(cellKey(si, sj));
  while (stack.length) {
    const { i, j } = stack.pop()!;
    for (const [di, dj] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ] as const) {
      const ni = i + di;
      const nj = j + dj;
      const k = cellKey(ni, nj);
      if (out.has(k)) continue;
      if (world.getCell(ni, nj) !== kind && !batch.has(k)) continue;
      out.add(k);
      stack.push({ i: ni, j: nj });
      if (out.size > 400) return out;
    }
  }
  return out;
}
