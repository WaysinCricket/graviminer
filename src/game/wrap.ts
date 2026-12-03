import { WORLD_CELLS_X, WORLD_CHUNKS_X, WORLD_WIDTH } from "./constants";

/** Wrap a cell column onto the cylindrical world. */
export function wrapCellX(i: number): number {
  const w = WORLD_CELLS_X;
  return ((i % w) + w) % w;
}

/** Wrap a chunk column. The world has WORLD_CHUNKS_X columns, not a power of two. */
export function wrapChunkX(cx: number): number {
  const w = WORLD_CHUNKS_X;
  return ((cx % w) + w) % w;
}

/** Shortest signed cell distance from `from` to `to` on the cylinder, in (-W/2, W/2]. */
export function wrapCellDelta(from: number, to: number): number {
  const w = WORLD_CELLS_X;
  let d = wrapCellX(to) - wrapCellX(from);
  if (d > w / 2) d -= w;
  if (d <= -w / 2) d += w;
  return d;
}

/** Shift `x` by whole world widths so it is as close as possible to `origin`. */
export function unwrapWorldX(x: number, origin: number): number {
  return x - WORLD_WIDTH * Math.round((x - origin) / WORLD_WIDTH);
}
