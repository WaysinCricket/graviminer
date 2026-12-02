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

/**
 * Build a local iso-contour of the terrain mask around a rectangle.
 * Samples sit at cell centers; the 0.5 contour follows cell borders and diagonals.
 * Never creates a rigid body per cell — just a short segment list for the solver.
 */
export function buildLocalContours(
  world: TerrainWorld,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): Segment[] {
  const i0 = Math.floor(minX / CELL) - 1;
  const j0 = Math.floor(minY / CELL) - 1;
  const i1 = Math.floor(maxX / CELL) + 1;
  const j1 = Math.floor(maxY / CELL) + 1;
  const segments: Segment[] = [];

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
        const a = interp(ea, x0, y0, x1, y1);
        const b = interp(eb, x0, y0, x1, y1);
        segments.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
      }
    }
  }
  return segments;
}
