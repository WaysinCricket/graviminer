import {
  CELL,
  CHUNK_CELLS,
  CHUNK_SIZE,
  KEEP_CHUNKS_ABOVE,
  KEEP_CHUNKS_BELOW,
  WORLD_CHUNKS_X,
  WORLD_CELLS_X,
} from "../game/constants";
import { generateCell } from "./generate";
import { Cell, isOre, isSolid } from "./materials";

export class Chunk {
  readonly cx: number;
  readonly cy: number;
  readonly cells: Uint8Array;
  dirty = true;
  /** Raster cache is owned by the renderer; the world only flags dirtiness. */
  cache: unknown = null;

  constructor(cx: number, cy: number, seed: number) {
    this.cx = cx;
    this.cy = cy;
    this.cells = new Uint8Array(CHUNK_CELLS * CHUNK_CELLS);
    const ox = cx * CHUNK_CELLS;
    const oy = cy * CHUNK_CELLS;
    for (let ly = 0; ly < CHUNK_CELLS; ly++) {
      for (let lx = 0; lx < CHUNK_CELLS; lx++) {
        this.cells[ly * CHUNK_CELLS + lx] = generateCell(ox + lx, oy + ly, seed);
      }
    }
  }

  get(lx: number, ly: number): number {
    return this.cells[ly * CHUNK_CELLS + lx]!;
  }

  set(lx: number, ly: number, value: number): void {
    const idx = ly * CHUNK_CELLS + lx;
    if (this.cells[idx] !== value) {
      this.cells[idx] = value;
      this.dirty = true;
    }
  }
}

function key(cx: number, cy: number): string {
  return `${cx},${cy}`;
}

export class TerrainWorld {
  readonly seed: number;
  readonly chunks = new Map<string, Chunk>();
  private readonly evicted = new Set<string>();

  constructor(seed: number) {
    this.seed = seed;
  }

  static cellIndex(world: number): number {
    return Math.floor(world / CELL);
  }

  worldToCell(x: number, y: number): { i: number; j: number } {
    return { i: Math.floor(x / CELL), j: Math.floor(y / CELL) };
  }

  getCell(i: number, j: number): number {
    if (i < 0 || i >= WORLD_CELLS_X) return Cell.Bedrock;
    const cx = Math.floor(i / CHUNK_CELLS);
    const cy = Math.floor(j / CHUNK_CELLS);
    const chunk = this.getChunk(cx, cy);
    const lx = i - cx * CHUNK_CELLS;
    const ly = j - cy * CHUNK_CELLS;
    return chunk.get(lx, ly);
  }

  setCell(i: number, j: number, value: number): boolean {
    if (i < 0 || i >= WORLD_CELLS_X) return false;
    const cx = Math.floor(i / CHUNK_CELLS);
    const cy = Math.floor(j / CHUNK_CELLS);
    const chunk = this.getChunk(cx, cy);
    const lx = i - cx * CHUNK_CELLS;
    const ly = j - cy * CHUNK_CELLS;
    const prev = chunk.get(lx, ly);
    if (prev === value) return false;
    chunk.set(lx, ly, value);
    return true;
  }

  getChunk(cx: number, cy: number): Chunk {
    const k = key(cx, cy);
    let chunk = this.chunks.get(k);
    if (!chunk) {
      chunk = new Chunk(cx, cy, this.seed);
      this.chunks.set(k, chunk);
      this.evicted.delete(k);
    }
    return chunk;
  }

  /** Load a vertical window of chunks around a world Y and drop the rest. */
  syncWindow(worldY: number): void {
    const cy = Math.floor(worldY / CHUNK_SIZE);
    const minY = cy - KEEP_CHUNKS_ABOVE;
    const maxY = cy + KEEP_CHUNKS_BELOW;
    for (const [k, chunk] of this.chunks) {
      if (chunk.cy < minY || chunk.cy > maxY || chunk.cx < 0 || chunk.cx >= WORLD_CHUNKS_X) {
        this.chunks.delete(k);
        this.evicted.add(k);
      }
    }
    for (let x = 0; x < WORLD_CHUNKS_X; x++) {
      for (let y = minY; y <= maxY; y++) {
        this.getChunk(x, y);
      }
    }
  }

  loadedCount(): number {
    return this.chunks.size;
  }

  wasEvicted(cx: number, cy: number): boolean {
    return this.evicted.has(key(cx, cy));
  }

  forCellsInRect(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    fn: (i: number, j: number, cell: number) => void,
  ): void {
    const i0 = Math.max(0, Math.floor(x0 / CELL));
    const j0 = Math.floor(y0 / CELL);
    const i1 = Math.min(WORLD_CELLS_X - 1, Math.floor(x1 / CELL));
    const j1 = Math.floor(y1 / CELL);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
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

  collectOresAt(wx: number, wy: number, radius: number): number[] {
    const r2 = radius * radius;
    const found: number[] = [];
    this.forCellsInRect(wx - radius, wy - radius, wx + radius, wy + radius, (i, j, cell) => {
      if (!isOre(cell)) return;
      const cx = (i + 0.5) * CELL;
      const cy = (j + 0.5) * CELL;
      const dx = cx - wx;
      const dy = cy - wy;
      if (dx * dx + dy * dy <= r2) {
        this.setCell(i, j, Cell.Empty);
        found.push(cell);
      }
    });
    return found;
  }

  isSolidWorld(x: number, y: number): boolean {
    return isSolid(this.getCell(Math.floor(x / CELL), Math.floor(y / CELL)));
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
