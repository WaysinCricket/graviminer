import { CHUNK_CELLS } from "../game/constants";
import { isOreExposedAt } from "../terrain/blocking";
import { hash2 } from "../terrain/noise";
import { Cell, isExplosiveOre, isLoose, isOre, isSolid, materialPaint } from "../terrain/materials";
import type { Chunk, TerrainWorld } from "../terrain/TerrainWorld";
import { createSurface, pixelsPerCell, visualGeneration } from "./context";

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

function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (n & 255) + amount));
  return `rgb(${r},${g},${b})`;
}

/**
 * Paint one chunk into a reused offscreen canvas at the current visual scale.
 * Dirty updates redraw only a padded rectangle; a new Canvas is allocated
 * only when the size or visual generation changes, or on the first paint.
 * Unexposed ore is baked in. Exposed ore is left as a socket; crystals are
 * drawn live later. Neighbor reads use peekCell so rendering never generates
 * chunks. Fills are calm flat colors — no dense random texture noise.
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
      if (isOre(cell) || isExplosiveOre(cell)) {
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
  ctx.fillStyle = "rgba(28, 26, 24, 0.35)";
  const inset = Math.max(0, ppc * 0.15);
  ctx.beginPath();
  const rr = Math.max(1, ppc * 0.25);
  roundedRectPath(ctx, x + inset, y + inset, ppc - inset * 2, ppc - inset * 2, rr);
  ctx.fill();
}

function paintBakedGem(
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  cell: number,
  x: number,
  y: number,
  ppc: number,
): void {
  const gem = getGemSprite(cell);
  const size = ppc * 0.7;
  const ox = x + (ppc - size) / 2;
  const oy = y + (ppc - size) / 2;
  if (gem) {
    ctx.globalAlpha = 0.7;
    ctx.drawImage(gem, ox, oy, size, size);
    ctx.globalAlpha = 1;
    return;
  }
  const paint = materialPaint(cell);
  ctx.fillStyle = paint.fill;
  ctx.fillRect(x + ppc * 0.25, y + ppc * 0.25, ppc * 0.5, ppc * 0.5);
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
  const paint = materialPaint(isOre(cell) ? Cell.Rock : cell);
  // Very large, quiet patches — not a dense or 2x2 noise pattern.
  const n = hash2(i >> 4, j >> 4, 77);
  const amount = Math.round((n - 0.5) * 8);
  ctx.fillStyle = shade(paint.fill, amount);
  ctx.fillRect(x, y, ppc, ppc);

  const up = peekSolid(world, i, j - 1);
  const down = peekSolid(world, i, j + 1);
  const left = peekSolid(world, i - 1, j);
  const right = peekSolid(world, i + 1, j);

  // Soft, thin contour tints on exposed edges. Not metal strokes.
  const edge = Math.max(1, Math.round(ppc * 0.14));
  if (!up) {
    ctx.fillStyle = shade(paint.fill, 22);
    ctx.fillRect(x, y, ppc, edge);
  }
  if (!down) {
    ctx.fillStyle = shade(paint.fill, -18);
    ctx.fillRect(x, y + ppc - edge, ppc, edge);
  }
  if (!left) {
    ctx.fillStyle = shade(paint.fill, 10);
    ctx.fillRect(x, y, edge, ppc);
  }
  if (!right) {
    ctx.fillStyle = shade(paint.fill, -12);
    ctx.fillRect(x + ppc - edge, y, edge, ppc);
  }

  // Round only outward corners so silhouettes feel softer. Physics is unchanged.
  const rad = Math.max(1.2, ppc * 0.32);
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "#000";
  if (!up && !left) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + rad, y);
    ctx.arc(x + rad, y + rad, rad, -Math.PI / 2, Math.PI, true);
    ctx.closePath();
    ctx.fill();
  }
  if (!up && !right) {
    ctx.beginPath();
    ctx.moveTo(x + ppc, y);
    ctx.lineTo(x + ppc, y + rad);
    ctx.arc(x + ppc - rad, y + rad, rad, 0, -Math.PI / 2, true);
    ctx.closePath();
    ctx.fill();
  }
  if (!down && !left) {
    ctx.beginPath();
    ctx.moveTo(x, y + ppc);
    ctx.lineTo(x, y + ppc - rad);
    ctx.arc(x + rad, y + ppc - rad, rad, Math.PI, Math.PI / 2, true);
    ctx.closePath();
    ctx.fill();
  }
  if (!down && !right) {
    ctx.beginPath();
    ctx.moveTo(x + ppc, y + ppc);
    ctx.lineTo(x + ppc - rad, y + ppc);
    ctx.arc(x + ppc - rad, y + ppc - rad, rad, Math.PI / 2, 0, true);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  if (isLoose(cell)) {
    ctx.save();
    ctx.strokeStyle = "rgba(40, 42, 46, 0.38)";
    ctx.lineWidth = Math.max(0.6, ppc * 0.08);
    ctx.lineCap = "round";
    const a = hash2(i, j, 91);
    const b = hash2(i, j, 93);
    ctx.beginPath();
    ctx.moveTo(x + ppc * (0.15 + a * 0.2), y + ppc * 0.2);
    ctx.lineTo(x + ppc * (0.45 + b * 0.2), y + ppc * 0.85);
    if (b > 0.4) {
      ctx.moveTo(x + ppc * 0.7, y + ppc * (0.25 + a * 0.2));
      ctx.lineTo(x + ppc * 0.35, y + ppc * (0.55 + b * 0.2));
    }
    ctx.stroke();
    ctx.restore();
  }
}

function roundedRectPath(
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

const gemCache = new Map<number, OffscreenCanvas | HTMLCanvasElement>();

/** Crisp geometric crystal, generated once. Flat facets, no glow canvas. */
export function getGemSprite(cell: number): OffscreenCanvas | HTMLCanvasElement | null {
  const hit = gemCache.get(cell);
  if (hit) return hit;
  const paint = materialPaint(cell);
  const surf = createSurface(48, 48);
  if (!surf) return null;
  const { canvas, ctx } = surf;
  ctx.translate(24, 24);
  ctx.fillStyle = paint.fill;
  crystalPath(ctx, cell, 14);
  ctx.fill();
  ctx.fillStyle = paint.speckle;
  crystalPath(ctx, cell, 7);
  ctx.fill();
  // Single flat facet highlight — not a stroke glow.
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.moveTo(-2, -10);
  ctx.lineTo(3, -4);
  ctx.lineTo(-4, -2);
  ctx.closePath();
  ctx.fill();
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
  } else if (cell === Cell.OreExplosive) {
    ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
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
  gemCache.clear();
}
