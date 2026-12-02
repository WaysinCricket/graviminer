import { CHUNK_CELLS } from "../game/constants";
import { isOreExposedAt } from "../terrain/blocking";
import { hash2 } from "../terrain/noise";
import { Cell, isOre, isSolid, materialPaint } from "../terrain/materials";
import type { Chunk, TerrainWorld } from "../terrain/TerrainWorld";
import { createSurface, pixelsPerCell, visualGeneration } from "./context";

type AtlasKind = "soil" | "clay" | "rock" | "hard" | "bedrock";

const atlas = new Map<string, OffscreenCanvas | HTMLCanvasElement>();

interface ChunkPaint {
  canvas: OffscreenCanvas | HTMLCanvasElement;
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
  gen: number;
  ppc: number;
}

const chunkCache = new WeakMap<Chunk, ChunkPaint>();

let canvasAllocations = 0;
let canvasReuses = 0;

export function textureCanvasAllocations(): number {
  return canvasAllocations;
}

export function textureCanvasReuses(): number {
  return canvasReuses;
}

export function resetTextureCacheStats(): void {
  canvasAllocations = 0;
  canvasReuses = 0;
}

function peekSolid(world: TerrainWorld, i: number, j: number): boolean {
  const cell = world.peekCell(i, j);
  if (cell === undefined) return true;
  return isSolid(cell);
}

function kindFor(cell: number): AtlasKind | null {
  switch (cell) {
    case Cell.Soil:
      return "soil";
    case Cell.Clay:
      return "clay";
    case Cell.Rock:
      return "rock";
    case Cell.HardRock:
      return "hard";
    case Cell.Bedrock:
      return "bedrock";
    default:
      return isOre(cell) ? "rock" : null;
  }
}

function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (n & 255) + amount));
  return `rgb(${r},${g},${b})`;
}

function paintAtlas(kind: AtlasKind, seed: number): OffscreenCanvas | HTMLCanvasElement | null {
  const key = `${kind}:${seed}`;
  const hit = atlas.get(key);
  if (hit) return hit;
  const size = 128;
  const surf = createSurface(size, size);
  if (!surf) return null;
  const { canvas, ctx } = surf;
  const paint =
    kind === "soil"
      ? materialPaint(Cell.Soil)
      : kind === "clay"
        ? materialPaint(Cell.Clay)
        : kind === "rock"
          ? materialPaint(Cell.Rock)
          : kind === "hard"
            ? materialPaint(Cell.HardRock)
            : materialPaint(Cell.Bedrock);
  ctx.fillStyle = paint.fill;
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = hash2(x + seed, y + seed * 3, seed);
      if (n > 0.62) {
        ctx.fillStyle = shade(paint.fill, 18);
        ctx.fillRect(x, y, 2, 2);
      } else if (n < 0.22) {
        ctx.fillStyle = shade(paint.fill, -22);
        ctx.fillRect(x, y, 2, 2);
      }
      if (n > 0.84) {
        ctx.fillStyle = paint.speckle;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  if (kind === "rock" || kind === "hard" || kind === "bedrock") {
    ctx.strokeStyle = paint.edge;
    ctx.lineWidth = kind === "hard" ? 1.6 : 1.1;
    ctx.globalAlpha = 0.55;
    for (let k = 0; k < 18; k++) {
      const n = hash2(k, seed, 19);
      ctx.beginPath();
      ctx.moveTo(n * size, hash2(k, seed, 21) * size);
      ctx.lineTo(hash2(k, seed, 23) * size, hash2(k, seed, 29) * size);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  atlas.set(key, canvas);
  return canvas;
}

/**
 * Paint one chunk into a reused offscreen canvas at the current visual scale.
 * Dirty updates redraw only a padded rectangle; a new Canvas is allocated
 * only when the size or visual generation changes, or on the first paint.
 * Unexposed ore is baked in. Exposed ore is left as a socket; crystals are
 * drawn live later. Neighbor reads use peekCell so rendering never generates
 * chunks.
 */
export function getChunkCanvas(
  world: TerrainWorld,
  chunk: Chunk,
): OffscreenCanvas | HTMLCanvasElement | null {
  const ppc = pixelsPerCell();
  const gen = visualGeneration();
  const prev = chunkCache.get(chunk);
  if (prev && !chunk.dirty && prev.gen === gen && prev.ppc === ppc) return prev.canvas;

  const px = CHUNK_CELLS * ppc;
  let paint = prev;
  let ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
  if (paint && paint.gen === gen && paint.ppc === ppc && paint.canvas.width === px && paint.canvas.height === px) {
    canvasReuses++;
    ctx = paint.ctx;
  } else {
    const surf = createSurface(px, px);
    if (!surf) return prev?.canvas ?? null;
    canvasAllocations++;
    paint = { canvas: surf.canvas, ctx: surf.ctx, gen, ppc };
    ctx = surf.ctx;
    chunk.dirtyAll = true;
    chunk.dirty = true;
  }

  ctx.imageSmoothingEnabled = false;
  const rect = chunk.takeDirtyRect();
  const x0 = rect.lx0 * ppc;
  const y0 = rect.ly0 * ppc;
  const rw = (rect.lx1 - rect.lx0 + 1) * ppc;
  const rh = (rect.ly1 - rect.ly0 + 1) * ppc;
  ctx.clearRect(x0, y0, rw, rh);

  const ox = chunk.cx * CHUNK_CELLS;
  const oy = chunk.cy * CHUNK_CELLS;

  for (let ly = rect.ly0; ly <= rect.ly1; ly++) {
    for (let lx = rect.lx0; lx <= rect.lx1; lx++) {
      const cell = chunk.get(lx, ly);
      if (!isSolid(cell)) continue;
      const exposedOre = isOre(cell) && isOreExposedAt(world, ox + lx, oy + ly, true);
      if (exposedOre) {
        paintSocket(ctx, lx * ppc, ly * ppc, ppc);
        continue;
      }
      paintCell(ctx, world, cell, ox + lx, oy + ly, lx * ppc, ly * ppc, ppc);
      if (isOre(cell)) {
        paintBakedGem(ctx, cell, lx * ppc, ly * ppc, ppc);
      }
    }
  }

  paint.gen = gen;
  paint.ppc = ppc;
  chunkCache.set(chunk, paint);
  return paint.canvas;
}

function paintSocket(
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  x: number,
  y: number,
  ppc: number,
): void {
  ctx.fillStyle = "rgba(10, 8, 12, 0.55)";
  ctx.fillRect(x, y, ppc, ppc);
}

function paintBakedGem(
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  cell: number,
  x: number,
  y: number,
  ppc: number,
): void {
  const gem = getGemSprite(cell);
  if (gem) {
    ctx.drawImage(gem, x, y, ppc, ppc);
    return;
  }
  const paint = materialPaint(cell);
  ctx.fillStyle = paint.fill;
  ctx.fillRect(x + ppc * 0.2, y + ppc * 0.2, ppc * 0.6, ppc * 0.6);
}

function paintCell(
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  world: TerrainWorld,
  cell: number,
  i: number,
  j: number,
  x: number,
  y: number,
  ppc: number,
): void {
  const kind = kindFor(cell);
  const tile = kind ? paintAtlas(kind, 77) : null;
  const n = hash2(i, j, 77);
  const sx = Math.floor(n * 96) % 96;
  const sy = Math.floor(hash2(j, i, 91) * 96) % 96;
  if (tile) {
    ctx.drawImage(tile, sx, sy, ppc, ppc, x, y, ppc, ppc);
  } else {
    const paint = materialPaint(isOre(cell) ? Cell.Rock : cell);
    ctx.fillStyle = paint.fill;
    ctx.fillRect(x, y, ppc, ppc);
  }
  if (isOre(cell)) {
    ctx.fillStyle = "rgba(10, 8, 12, 0.35)";
    ctx.fillRect(x, y, ppc, ppc);
  }
  const up = peekSolid(world, i, j - 1);
  const down = peekSolid(world, i, j + 1);
  const left = peekSolid(world, i - 1, j);
  const right = peekSolid(world, i + 1, j);
  const paint = materialPaint(isOre(cell) ? Cell.Rock : cell);
  const edge = Math.max(1, Math.round(ppc * 0.18));
  ctx.fillStyle = paint.edge;
  if (!up) ctx.fillRect(x, y, ppc, edge);
  if (!down) ctx.fillRect(x, y + ppc - edge, ppc, edge);
  if (!left) ctx.fillRect(x, y, edge, ppc);
  if (!right) ctx.fillRect(x + ppc - edge, y, edge, ppc);
}

const gemCache = new Map<number, OffscreenCanvas | HTMLCanvasElement>();

/** Crisp crystal sprite for a given ore type, generated once. */
export function getGemSprite(cell: number): OffscreenCanvas | HTMLCanvasElement | null {
  const hit = gemCache.get(cell);
  if (hit) return hit;
  const paint = materialPaint(cell);
  const surf = createSurface(48, 48);
  if (!surf) return null;
  const { canvas, ctx } = surf;
  ctx.translate(24, 24);
  ctx.fillStyle = paint.edge;
  crystalPath(ctx, cell, 15);
  ctx.fill();
  ctx.fillStyle = paint.fill;
  crystalPath(ctx, cell, 12);
  ctx.fill();
  ctx.fillStyle = paint.speckle;
  crystalPath(ctx, cell, 6);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-3, -8);
  ctx.lineTo(-1, 2);
  ctx.stroke();
  gemCache.set(cell, canvas);
  return canvas;
}

function crystalPath(
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  cell: number,
  r: number,
): void {
  ctx.beginPath();
  if (cell === Cell.OreCrystal) {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  } else if (cell === Cell.OreGold) {
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.7, -r * 0.15);
    ctx.lineTo(r * 0.55, r);
    ctx.lineTo(-r * 0.55, r);
    ctx.lineTo(-r * 0.7, -r * 0.15);
  } else if (cell === Cell.OreSilver) {
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.85, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.85, 0);
  } else {
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.75, r * 0.2);
    ctx.lineTo(r * 0.25, r);
    ctx.lineTo(-r * 0.55, r * 0.35);
    ctx.lineTo(-r * 0.7, -r * 0.2);
  }
  ctx.closePath();
}

export function clearTextureCaches(): void {
  atlas.clear();
  gemCache.clear();
}
