import { CELL } from "../game/constants";
import { isOre, isSolid, materialPaint } from "../terrain/materials";
import { hash2 } from "../terrain/noise";
import type { Chunk, TerrainWorld } from "../terrain/TerrainWorld";

const cacheCanvases = new WeakMap<Chunk, HTMLCanvasElement>();

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (n & 255) + amount));
  return `rgb(${r},${g},${b})`;
}

/** Paint one chunk into an offscreen canvas. Only rebuilt when the chunk is dirty. */
export function getChunkCanvas(
  world: TerrainWorld,
  chunk: Chunk,
): HTMLCanvasElement {
  let canvas = cacheCanvases.get(chunk);
  const size = chunk.cells.length > 0 ? Math.sqrt(chunk.cells.length) : 32;
  const px = size * CELL;
  if (!canvas) {
    canvas = makeCanvas(px, px);
    cacheCanvases.set(chunk, canvas);
    chunk.dirty = true;
  }
  if (!chunk.dirty) return canvas;

  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, px, px);
  const ox = chunk.cx * size;
  const oy = chunk.cy * size;
  for (let ly = 0; ly < size; ly++) {
    for (let lx = 0; lx < size; lx++) {
      const cell = chunk.get(lx, ly);
      if (!isSolid(cell)) continue;
      const i = ox + lx;
      const j = oy + ly;
      const paint = materialPaint(cell);
      const n = hash2(i, j, 77);
      const x = lx * CELL;
      const y = ly * CELL;
      ctx.fillStyle = n > 0.7 ? shade(paint.fill, 14) : n < 0.22 ? shade(paint.fill, -16) : paint.fill;
      ctx.fillRect(x, y, CELL, CELL);
      if (n > 0.55) {
        ctx.fillStyle = paint.speckle;
        ctx.fillRect(x + (n * 13) % (CELL - 1), y + (n * 27) % (CELL - 1), 1, 1);
      }

      const up = isSolid(world.getCell(i, j - 1));
      const down = isSolid(world.getCell(i, j + 1));
      const left = isSolid(world.getCell(i - 1, j));
      const right = isSolid(world.getCell(i + 1, j));
      ctx.fillStyle = paint.edge;
      if (!up) ctx.fillRect(x, y, CELL, 1);
      if (!down) ctx.fillRect(x, y + CELL - 1, CELL, 1);
      if (!left) ctx.fillRect(x, y, 1, CELL);
      if (!right) ctx.fillRect(x + CELL - 1, y, 1, CELL);

      if (isOre(cell) && paint.glow) {
        ctx.fillStyle = paint.glow;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.arc(x + CELL / 2, y + CELL / 2, CELL * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(x + CELL / 2, y + CELL / 2, CELL * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  chunk.dirty = false;
  return canvas;
}

