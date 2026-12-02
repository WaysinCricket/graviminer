import { CELL } from "../game/constants";
import type { TerrainWorld } from "../terrain/TerrainWorld";
import {
  buildLocalContoursInto,
  contourCellBounds,
  type Segment,
} from "./marchingSquares";

const STAMP_CAP = 48;

/**
 * Versioned local contour cache. Reuses segments when the miner stays in the
 * same cell AABB and none of the overlapping chunks (including borders) changed.
 */
export class ContourCache {
  rebuilds = 0;
  readonly segments: Segment[] = [];
  used = 0;

  private i0 = 0;
  private j0 = 0;
  private i1 = 0;
  private j1 = 0;
  private filled = false;
  private readonly stamps = new Int32Array(STAMP_CAP);
  private stampLen = 0;

  resetCounters(): void {
    this.rebuilds = 0;
  }

  invalidate(): void {
    this.filled = false;
  }

  get(
    world: TerrainWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
  ): { segments: Segment[]; length: number } {
    const b = contourCellBounds(minX, minY, maxX, maxY);
    // Reuse if the new query is inside a slightly padded cached window
    // so sub-cell jitter at a grid line does not rebuild every step.
    if (
      this.filled &&
      b.i0 >= this.i0 &&
      b.j0 >= this.j0 &&
      b.i1 <= this.i1 &&
      b.j1 <= this.j1 &&
      this.stampsMatch(world, this.i0, this.j0, this.i1, this.j1)
    ) {
      return { segments: this.segments, length: this.used };
    }
    const pad = 2;
    this.i0 = b.i0 - pad;
    this.j0 = b.j0 - pad;
    this.i1 = b.i1 + pad;
    this.j1 = b.j1 + pad;
    const x0 = this.i0 * CELL;
    const y0 = this.j0 * CELL;
    const x1 = this.i1 * CELL;
    const y1 = this.j1 * CELL;
    this.used = buildLocalContoursInto(world, x0, y0, x1, y1, this.segments);
    this.stampLen = world.collectChunkRevisions(this.i0, this.j0, this.i1, this.j1, this.stamps);
    this.filled = true;
    this.rebuilds++;
    return { segments: this.segments, length: this.used };
  }

  private stampsMatch(world: TerrainWorld, i0: number, j0: number, i1: number, j1: number): boolean {
    const n = world.collectChunkRevisions(i0, j0, i1, j1, scratchStamps);
    if (n !== this.stampLen) return false;
    for (let i = 0; i < n; i++) {
      if (scratchStamps[i] !== this.stamps[i]) return false;
    }
    return true;
  }
}

const scratchStamps = new Int32Array(STAMP_CAP);
