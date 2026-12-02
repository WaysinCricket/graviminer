import { CELL } from "../game/constants";
import { isSolid } from "../terrain/materials";
import type { TerrainWorld } from "../terrain/TerrainWorld";

export interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

const EDGE: [number, number][][] = [
  [],
  [[0, 3]],
  [[0, 1]],
  [[1, 3]],
  [[1, 2]],
  [
    [0, 1],
    [2, 3],
  ],
  [[0, 2]],
  [[2, 3]],
  [[2, 3]],
  [[0, 2]],
  [
    [0, 3],
    [1, 2],
  ],
  [[1, 2]],
  [[1, 3]],
  [[0, 1]],
  [[0, 3]],
  [],
];

function interp(
  edge: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): { x: number; y: number } {
  switch (edge) {
    case 0:
      return { x: (x0 + x1) * 0.5, y: y0 };
    case 1:
      return { x: x1, y: (y0 + y1) * 0.5 };
    case 2:
      return { x: (x0 + x1) * 0.5, y: y1 };
    default:
      return { x: x0, y: (y0 + y1) * 0.5 };
  }
}

function writeInterp(
  edge: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  out: Segment,
  which: "a" | "b",
): void {
  const p = interp(edge, x0, y0, x1, y1);
  if (which === "a") {
    out.ax = p.x;
    out.ay = p.y;
  } else {
    out.bx = p.x;
    out.by = p.y;
  }
}

/**
 * Build a local iso-contour of the terrain mask around a rectangle.
 * Writes into `out` starting at 0 and returns the new length (no per-cell bodies).
 */
export function buildLocalContoursInto(
  world: TerrainWorld,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  out: Segment[],
): number {
  const i0 = Math.floor(minX / CELL) - 1;
  const j0 = Math.floor(minY / CELL) - 1;
  const i1 = Math.floor(maxX / CELL) + 1;
  const j1 = Math.floor(maxY / CELL) + 1;
  let n = 0;

  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      const tl = isSolid(world.getCell(i, j)) ? 1 : 0;
      const tr = isSolid(world.getCell(i + 1, j)) ? 1 : 0;
      const br = isSolid(world.getCell(i + 1, j + 1)) ? 1 : 0;
      const bl = isSolid(world.getCell(i, j + 1)) ? 1 : 0;
      const idx = tl | (tr << 1) | (br << 2) | (bl << 3);
      if (idx === 0 || idx === 15) continue;
      const x0 = (i + 0.5) * CELL;
      const y0 = (j + 0.5) * CELL;
      const x1 = x0 + CELL;
      const y1 = y0 + CELL;
      const edges = EDGE[idx]!;
      for (const [ea, eb] of edges) {
        let seg = out[n];
        if (!seg) {
          seg = { ax: 0, ay: 0, bx: 0, by: 0 };
          out[n] = seg;
        }
        writeInterp(ea, x0, y0, x1, y1, seg, "a");
        writeInterp(eb, x0, y0, x1, y1, seg, "b");
        n++;
      }
    }
  }
  return n;
}

export function buildLocalContours(
  world: TerrainWorld,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): Segment[] {
  const out: Segment[] = [];
  const n = buildLocalContoursInto(world, minX, minY, maxX, maxY, out);
  out.length = n;
  return out;
}

export function contourCellBounds(minX: number, minY: number, maxX: number, maxY: number): {
  i0: number;
  j0: number;
  i1: number;
  j1: number;
} {
  return {
    i0: Math.floor(minX / CELL) - 1,
    j0: Math.floor(minY / CELL) - 1,
    i1: Math.floor(maxX / CELL) + 1,
    j1: Math.floor(maxY / CELL) + 1,
  };
}
