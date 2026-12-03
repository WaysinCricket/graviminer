import {
  CELL,
  CHUNK_CELLS,
  CHUNK_SIZE,
  EVICTED_SET_CAP,
  KEEP_CHUNKS_ABOVE,
  KEEP_CHUNKS_BELOW,
  PREFETCH_CHUNKS_BELOW,
  PREFETCH_CHUNKS_PER_PUMP,
  WORLD_CHUNKS_X,
  WORLD_CELLS_X,
} from "../game/constants";
import { nowMs } from "../game/perf";
import { wrapCellX, wrapChunkX } from "../game/wrap";
import { generateCell } from "./generate";
import { isBlocking } from "./blocking";
import { Cell, isOre, isSolid } from "./materials";

export function packChunkKey(cx: number, cy: number): number {
  return ((cy + 0x80000) << 3) | (wrapChunkX(cx) & 7);
}

export interface DirtyRect {
  lx0: number;
  ly0: number;
  lx1: number;
  ly1: number;
  all: boolean;
}

export class Chunk {
  readonly cx: number;
  readonly cy: number;
  readonly cells: Uint8Array;
  dirty = true;
  /** When true the whole chunk raster must be rebuilt. */
  dirtyAll = true;
  dirtyLx0 = 0;
  dirtyLy0 = 0;
  dirtyLx1 = CHUNK_CELLS - 1;
  dirtyLy1 = CHUNK_CELLS - 1;
  /** Incremented on any cell mutation; neighbors may also bump at borders. */
  revision = 1;
  /** Raster cache is owned by the renderer; the world only flags dirtiness. */
  cache: unknown = null;
  /** Packed local ore coordinates: lx | (ly << 8) | (cell << 16). */
  ores: number[] = [];

  constructor(cx: number, cy: number, seed: number) {
    this.cx = cx;
    this.cy = cy;
    this.cells = new Uint8Array(CHUNK_CELLS * CHUNK_CELLS);
    const ox = cx * CHUNK_CELLS;
    const oy = cy * CHUNK_CELLS;
    for (let ly = 0; ly < CHUNK_CELLS; ly++) {
      for (let lx = 0; lx < CHUNK_CELLS; lx++) {
        const cell = generateCell(ox + lx, oy + ly, seed);
        this.cells[ly * CHUNK_CELLS + lx] = cell;
        if (isOre(cell)) this.ores.push(lx | (ly << 8) | (cell << 16));
      }
    }
  }

  get(lx: number, ly: number): number {
    return this.cells[ly * CHUNK_CELLS + lx]!;
  }

  set(lx: number, ly: number, value: number): void {
    const idx = ly * CHUNK_CELLS + lx;
    const prev = this.cells[idx]!;
    if (prev === value) return;
    this.cells[idx] = value;
    this.markDirtyCell(lx, ly);
    this.revision++;
    if (isOre(prev) || isOre(value)) this.rewriteOre(lx, ly, prev, value);
  }

  markDirtyCell(lx: number, ly: number, radius = 1): void {
    this.dirty = true;
    if (this.dirtyAll) return;
    const x0 = Math.max(0, lx - radius);
    const y0 = Math.max(0, ly - radius);
    const x1 = Math.min(CHUNK_CELLS - 1, lx + radius);
    const y1 = Math.min(CHUNK_CELLS - 1, ly + radius);
    if (this.dirtyLx1 < this.dirtyLx0) {
      this.dirtyLx0 = x0;
      this.dirtyLy0 = y0;
      this.dirtyLx1 = x1;
      this.dirtyLy1 = y1;
      return;
    }
    this.dirtyLx0 = Math.min(this.dirtyLx0, x0);
    this.dirtyLy0 = Math.min(this.dirtyLy0, y0);
    this.dirtyLx1 = Math.max(this.dirtyLx1, x1);
    this.dirtyLy1 = Math.max(this.dirtyLy1, y1);
  }

  markDirtyEdge(side: "left" | "right" | "top" | "bottom"): void {
    this.dirty = true;
    if (this.dirtyAll) return;
    if (side === "left") {
      this.dirtyLx0 = 0;
      this.dirtyLx1 = Math.max(this.dirtyLx1 < this.dirtyLx0 ? 0 : this.dirtyLx1, 1);
      this.dirtyLy0 = 0;
      this.dirtyLy1 = CHUNK_CELLS - 1;
    } else if (side === "right") {
      this.dirtyLx0 = Math.min(this.dirtyLx1 < this.dirtyLx0 ? CHUNK_CELLS - 2 : this.dirtyLx0, CHUNK_CELLS - 2);
      this.dirtyLx1 = CHUNK_CELLS - 1;
      this.dirtyLy0 = 0;
      this.dirtyLy1 = CHUNK_CELLS - 1;
    } else if (side === "top") {
      this.dirtyLy0 = 0;
      this.dirtyLy1 = Math.max(this.dirtyLy1 < this.dirtyLy0 ? 0 : this.dirtyLy1, 1);
      this.dirtyLx0 = 0;
      this.dirtyLx1 = CHUNK_CELLS - 1;
    } else {
      this.dirtyLy0 = Math.min(this.dirtyLy1 < this.dirtyLy0 ? CHUNK_CELLS - 2 : this.dirtyLy0, CHUNK_CELLS - 2);
      this.dirtyLy1 = CHUNK_CELLS - 1;
      this.dirtyLx0 = 0;
      this.dirtyLx1 = CHUNK_CELLS - 1;
    }
  }

  takeDirtyRect(): DirtyRect {
    const all = this.dirtyAll || this.dirtyLx1 < this.dirtyLx0;
    const rect: DirtyRect = all
      ? { lx0: 0, ly0: 0, lx1: CHUNK_CELLS - 1, ly1: CHUNK_CELLS - 1, all: true }
      : { lx0: this.dirtyLx0, ly0: this.dirtyLy0, lx1: this.dirtyLx1, ly1: this.dirtyLy1, all: false };
    this.dirty = false;
    this.dirtyAll = false;
    this.dirtyLx0 = CHUNK_CELLS;
    this.dirtyLy0 = CHUNK_CELLS;
    this.dirtyLx1 = -1;
    this.dirtyLy1 = -1;
    return rect;
  }

  private rewriteOre(lx: number, ly: number, prev: number, value: number): void {
    if (isOre(prev)) {
      const packBase = lx | (ly << 8);
      for (let i = this.ores.length - 1; i >= 0; i--) {
        if ((this.ores[i]! & 0xffff) === packBase) {
          this.ores.splice(i, 1);
          break;
        }
      }
    }
    if (isOre(value)) this.ores.push(lx | (ly << 8) | (value << 16));
  }
}

export class TerrainWorld {
  readonly seed: number;
  readonly chunks = new Map<number, Chunk>();
  /** Last map-generation cost, milliseconds, for the perf HUD. */
  lastMapGenMs = 0;
  lastGenerated = 0;

  private readonly evicted = new Set<number>();
  private evictedOrder: number[] = [];
  private lastMinY: number | null = null;
  private lastMaxY: number | null = null;
  private prefetchQ: number[] = [];

  constructor(seed: number) {
    this.seed = seed;
  }

  static cellIndex(world: number): number {
    return Math.floor(world / CELL);
  }

  worldToCell(x: number, y: number): { i: number; j: number } {
    return { i: Math.floor(x / CELL), j: Math.floor(y / CELL) };
  }

  peekChunk(cx: number, cy: number): Chunk | undefined {
    return this.chunks.get(packChunkKey(wrapChunkX(cx), cy));
  }

  /**
   * Read a cell without generating chunks. X is cylindrical: columns wrap.
   * A missing chunk returns undefined so callers can avoid implicit generation.
   */
  peekCell(i: number, j: number): number | undefined {
    const ii = wrapCellX(i);
    const cx = Math.floor(ii / CHUNK_CELLS);
    const cy = Math.floor(j / CHUNK_CELLS);
    const chunk = this.peekChunk(cx, cy);
    if (!chunk) return undefined;
    const lx = ii - cx * CHUNK_CELLS;
    const ly = j - cy * CHUNK_CELLS;
    return chunk.get(lx, ly);
  }

  getCell(i: number, j: number): number {
    const ii = wrapCellX(i);
    const cx = Math.floor(ii / CHUNK_CELLS);
    const cy = Math.floor(j / CHUNK_CELLS);
    const chunk = this.getChunk(cx, cy);
    const lx = ii - cx * CHUNK_CELLS;
    const ly = j - cy * CHUNK_CELLS;
    return chunk.get(lx, ly);
  }

  setCell(i: number, j: number, value: number): boolean {
    const ii = wrapCellX(i);
    const cx = Math.floor(ii / CHUNK_CELLS);
    const cy = Math.floor(j / CHUNK_CELLS);
    const chunk = this.getChunk(cx, cy);
    const lx = ii - cx * CHUNK_CELLS;
    const ly = j - cy * CHUNK_CELLS;
    const prev = chunk.get(lx, ly);
    if (prev === value) return false;
    chunk.set(lx, ly, value);
    this.bumpBorderNeighbors(cx, cy, lx, ly);
    return true;
  }

  /** If a mutated cell sits on a chunk edge, bump the neighbor so contour and visual caches miss. */
  private bumpNeighbor(cx: number, cy: number, edge?: "left" | "right" | "top" | "bottom"): void {
    const n = this.peekChunk(cx, cy);
    if (!n) return;
    n.revision++;
    if (edge) n.markDirtyEdge(edge);
    else n.markDirtyCell(16, 16, 16);
  }

  private bumpBorderNeighbors(cx: number, cy: number, lx: number, ly: number): void {
    if (lx === 0) this.bumpNeighbor(cx - 1, cy, "right");
    if (lx === CHUNK_CELLS - 1) this.bumpNeighbor(cx + 1, cy, "left");
    if (ly === 0) this.bumpNeighbor(cx, cy - 1, "bottom");
    if (ly === CHUNK_CELLS - 1) this.bumpNeighbor(cx, cy + 1, "top");
    if (lx === 0 && ly === 0) this.bumpNeighbor(cx - 1, cy - 1);
    if (lx === CHUNK_CELLS - 1 && ly === 0) this.bumpNeighbor(cx + 1, cy - 1);
    if (lx === 0 && ly === CHUNK_CELLS - 1) this.bumpNeighbor(cx - 1, cy + 1);
    if (lx === CHUNK_CELLS - 1 && ly === CHUNK_CELLS - 1) this.bumpNeighbor(cx + 1, cy + 1);
  }

  getChunk(cx: number, cy: number): Chunk {
    const wx = wrapChunkX(cx);
    const k = packChunkKey(wx, cy);
    let chunk = this.chunks.get(k);
    if (!chunk) {
      const t0 = nowMs();
      chunk = new Chunk(wx, cy, this.seed);
      this.lastMapGenMs += nowMs() - t0;
      this.lastGenerated++;
      this.chunks.set(k, chunk);
      this.forgetEvicted(k);
    }
    return chunk;
  }

  private windowIsReady(minY: number, maxY: number): boolean {
    if (this.lastMinY === null || this.lastMaxY === null) return false;
    if (this.lastMinY > minY || this.lastMaxY < maxY) return false;
    for (let y = minY; y <= maxY; y++) {
      for (let x = 0; x < WORLD_CHUNKS_X; x++) {
        if (!this.chunks.has(packChunkKey(x, y))) return false;
      }
    }
    return true;
  }

  /**
   * Load a vertical window of chunks around a world Y and drop the rest.
   * No-ops when the miner is still inside a sufficient, fully loaded window.
   */
  syncWindow(worldY: number): void {
    const cy = Math.floor(worldY / CHUNK_SIZE);
    const minY = cy - KEEP_CHUNKS_ABOVE;
    const maxY = cy + KEEP_CHUNKS_BELOW;
    if (this.windowIsReady(minY, maxY)) {
      this.enqueuePrefetch(maxY + 1, maxY + PREFETCH_CHUNKS_BELOW);
      return;
    }

    this.lastMapGenMs = 0;
    this.lastGenerated = 0;

    const keepMin = minY;
    const keepMax = maxY + PREFETCH_CHUNKS_BELOW;
    for (const [k, chunk] of this.chunks) {
      if (chunk.cy < keepMin || chunk.cy > keepMax || chunk.cx < 0 || chunk.cx >= WORLD_CHUNKS_X) {
        this.chunks.delete(k);
        this.rememberEvicted(k);
      }
    }
    for (let x = 0; x < WORLD_CHUNKS_X; x++) {
      for (let y = minY; y <= maxY; y++) {
        this.getChunk(x, y);
      }
    }
    this.lastMinY = minY;
    this.lastMaxY = maxY;
    this.enqueuePrefetch(maxY + 1, maxY + PREFETCH_CHUNKS_BELOW);
  }

  private enqueuePrefetch(fromY: number, toY: number): void {
    for (let y = fromY; y <= toY; y++) {
      if (!this.prefetchQ.includes(y)) this.prefetchQ.push(y);
    }
  }

  /** Generate a few upcoming chunks each frame so a boundary cross is cheap. */
  pumpPrefetch(budget = PREFETCH_CHUNKS_PER_PUMP): number {
    let n = 0;
    this.lastMapGenMs = 0;
    this.lastGenerated = 0;
    while (n < budget && this.prefetchQ.length > 0) {
      const y = this.prefetchQ.shift()!;
      if (this.lastMinY !== null && this.lastMaxY !== null) {
        const maxKeep = this.lastMaxY + PREFETCH_CHUNKS_BELOW;
        if (y < this.lastMinY || y > maxKeep) continue;
      }
      for (let x = 0; x < WORLD_CHUNKS_X; x++) {
        if (!this.chunks.has(packChunkKey(x, y))) {
          this.getChunk(x, y);
          n++;
        }
      }
    }
    return n;
  }

  private rememberEvicted(k: number): void {
    if (this.evicted.has(k)) return;
    this.evicted.add(k);
    this.evictedOrder.push(k);
    while (this.evictedOrder.length > EVICTED_SET_CAP) {
      const old = this.evictedOrder.shift()!;
      this.evicted.delete(old);
    }
  }

  private forgetEvicted(k: number): void {
    if (!this.evicted.has(k)) return;
    this.evicted.delete(k);
  }

  loadedCount(): number {
    return this.chunks.size;
  }

  evictedCount(): number {
    return this.evicted.size;
  }

  wasEvicted(cx: number, cy: number): boolean {
    return this.evicted.has(packChunkKey(cx, cy));
  }

  forCellsInRect(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    fn: (i: number, j: number, cell: number) => void,
  ): void {
    const i0 = Math.floor(x0 / CELL);
    const j0 = Math.floor(y0 / CELL);
    const i1 = Math.floor(x1 / CELL);
    const j1 = Math.floor(y1 / CELL);
    const span = i1 - i0;
    const iMax = span >= WORLD_CELLS_X ? i0 + WORLD_CELLS_X - 1 : i1;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= iMax; i++) {
        fn(i, j, this.getCell(i, j));
      }
    }
  }

  carveCircle(wx: number, wy: number, radius: number, onlySolid = true): number {
    const r2 = radius * radius;
    let n = 0;
    this.forCellsInRect(wx - radius, wy - radius, wx + radius, wy + radius, (i, j, cell) => {
      if (cell === Cell.Bedrock) return;
      if (onlySolid && !isSolid(cell)) return;
      const cx = (i + 0.5) * CELL;
      const cy = (j + 0.5) * CELL;
      const dx = cx - wx;
      const dy = cy - wy;
      if (dx * dx + dy * dy <= r2) {
        if (this.setCell(i, j, Cell.Empty)) n++;
      }
    });
    return n;
  }

  /** Place a compact ore cluster, overwriting diggable rock but not bedrock. */
  plantOre(wx: number, wy: number, kind: number, radius: number): number {
    const r2 = radius * radius;
    let n = 0;
    this.forCellsInRect(wx - radius, wy - radius, wx + radius, wy + radius, (i, j, cell) => {
      if (cell === Cell.Bedrock || cell === Cell.Empty) return;
      const cx = (i + 0.5) * CELL;
      const cy = (j + 0.5) * CELL;
      const dx = cx - wx;
      const dy = cy - wy;
      if (dx * dx + dy * dy <= r2) {
        if (this.setCell(i, j, kind)) n++;
      }
    });
    return n;
  }

  collectOresAt(wx: number, wy: number, radius: number): { cell: number; x: number; y: number; i: number; j: number }[] {
    const r2 = radius * radius;
    const found: { cell: number; x: number; y: number; i: number; j: number }[] = [];
    this.forCellsInRect(wx - radius, wy - radius, wx + radius, wy + radius, (i, j, cell) => {
      if (!isOre(cell)) return;
      const cx = (i + 0.5) * CELL;
      const cy = (j + 0.5) * CELL;
      const dx = cx - wx;
      const dy = cy - wy;
      if (dx * dx + dy * dy <= r2) {
        this.setCell(i, j, Cell.Empty);
        found.push({ cell, x: cx, y: cy, i, j });
      }
    });
    return found;
  }

  isSolidWorld(x: number, y: number): boolean {
    return isSolid(this.getCell(Math.floor(x / CELL), Math.floor(y / CELL)));
  }

  isBlockingWorld(x: number, y: number): boolean {
    return isBlocking(this, Math.floor(x / CELL), Math.floor(y / CELL));
  }

  /**
   * Collect revision stamps for every chunk overlapping a cell AABB (inclusive).
   * Used by the collision contour cache to invalidate across chunk borders.
   */
  collectChunkRevisions(i0: number, j0: number, i1: number, j1: number, out: Int32Array): number {
    const cx0 = Math.floor(i0 / CHUNK_CELLS);
    const cy0 = Math.floor(j0 / CHUNK_CELLS);
    const cx1 = Math.floor(i1 / CHUNK_CELLS);
    const cy1 = Math.floor(j1 / CHUNK_CELLS);
    let n = 0;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const ch = this.peekChunk(cx, cy);
        const rev = ch ? ch.revision : -1;
        if (n < out.length) out[n] = packChunkKey(cx, cy);
        n++;
        if (n < out.length) out[n] = rev;
        n++;
      }
    }
    return n;
  }
}

export function fillRect(
  world: TerrainWorld,
  i0: number,
  j0: number,
  i1: number,
  j1: number,
  cell: number,
): void {
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      world.setCell(i, j, cell);
    }
  }
}
