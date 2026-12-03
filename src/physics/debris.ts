import { CELL, DEBRIS_MAX_SIZE, DEBRIS_SEARCH_CAP } from "../game/constants";
import { wrapCellX } from "../game/wrap";
import { Cell, isDiggable } from "../terrain/materials";
import type { TerrainWorld } from "../terrain/TerrainWorld";

export interface DebrisCell {
  i: number;
  j: number;
  cell: number;
  x: number;
  y: number;
}

function key(i: number, j: number): number {
  return ((j + 0x100000) << 12) | (wrapCellX(i) + 0x800);
}

/**
 * Convert small isolated dirt (and small loose rock) near recently carved
 * cells into empty space. Flood fill is 4-connected and aborts if the
 * component touches bedrock or grows past the search cap, so intact strata
 * are never removed.
 */
export function collectIsolatedDebris(
  world: TerrainWorld,
  seeds: { i: number; j: number }[],
  maxSize = DEBRIS_MAX_SIZE,
  searchCap = DEBRIS_SEARCH_CAP,
): DebrisCell[] {
  const visited = new Set<number>();
  const removed: DebrisCell[] = [];

  const starts: { i: number; j: number }[] = [];
  const seenStart = new Set<number>();
  for (const s of seeds) {
    for (const [di, dj] of [
      [0, 0],
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ] as const) {
      const i = s.i + di;
      const j = s.j + dj;
      const k = key(i, j);
      if (seenStart.has(k)) continue;
      seenStart.add(k);
      starts.push({ i, j });
    }
  }

  for (const start of starts) {
    const startKey = key(start.i, start.j);
    if (visited.has(startKey)) continue;
    const startCell = world.getCell(start.i, start.j);
    if (startCell === Cell.Bedrock || !isDiggable(startCell)) continue;

    const stack = [start];
    const component: { i: number; j: number; cell: number }[] = [];
    let touchesBedrock = false;
    let overflow = false;
    const local = new Set<number>();

    while (stack.length) {
      const cur = stack.pop()!;
      const k = key(cur.i, cur.j);
      if (local.has(k)) continue;
      local.add(k);
      const cell = world.getCell(cur.i, cur.j);
      if (cell === Cell.Bedrock) {
        touchesBedrock = true;
        break;
      }
      if (!isDiggable(cell)) continue;
      component.push({ i: cur.i, j: cur.j, cell });
      if (component.length > searchCap) {
        overflow = true;
        break;
      }
      stack.push({ i: cur.i - 1, j: cur.j });
      stack.push({ i: cur.i + 1, j: cur.j });
      stack.push({ i: cur.i, j: cur.j - 1 });
      stack.push({ i: cur.i, j: cur.j + 1 });
    }

    for (const k of local) visited.add(k);
    if (touchesBedrock || overflow || component.length === 0 || component.length > maxSize) {
      continue;
    }
    for (const c of component) {
      if (world.setCell(c.i, c.j, Cell.Empty)) {
        removed.push({
          i: c.i,
          j: c.j,
          cell: c.cell,
          x: (c.i + 0.5) * CELL,
          y: (c.j + 0.5) * CELL,
        });
      }
    }
  }
  return removed;
}
