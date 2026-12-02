import { CELL, DIG_BRUSH, DIG_HALF_ANGLE, DIG_RANGE, MINER_RADIUS } from "../game/constants";
import type { MinerBody } from "../physics/MinerBody";
import { isDiggable } from "../terrain/materials";
import type { TerrainWorld } from "../terrain/TerrainWorld";
import type { EnergySystem } from "./EnergySystem";

export function pointInDigSector(
  px: number,
  py: number,
  body: MinerBody,
  range = DIG_RANGE,
  halfAngle = DIG_HALF_ANGLE,
): boolean {
  const dx = px - body.x;
  const dy = py - body.y;
  const dist = Math.hypot(dx, dy);
  if (dist > range) return false;
  if (dist < 1e-6) return true;
  const fx = body.facingX;
  const fy = body.facingY;
  const dot = (dx * fx + dy * fy) / dist;
  return dot >= Math.cos(halfAngle);
}

/** World point along the miner's local facing, for hold-to-dig buttons. */
export function localDigTarget(
  body: MinerBody,
  lane: -1 | 0 | 1,
  range = DIG_RANGE,
  halfAngle = DIG_HALF_ANGLE,
): { x: number; y: number } {
  const dist = Math.min(range * 0.62, range - 4) + MINER_RADIUS * 0.15;
  const ang = body.angle + lane * halfAngle * 0.7;
  return {
    x: body.x + Math.sin(ang) * dist,
    y: body.y + Math.cos(ang) * dist,
  };
}

export interface DigResult {
  erased: { i: number; j: number; cell: number; x: number; y: number }[];
  rejectedOutOfSector: boolean;
  rejectedNoEnergy: boolean;
}

export interface DigOptions {
  brush?: number;
  range?: number;
  /** Stop after this many successfully erased cells (time-based budget). */
  maxCells?: number;
}

/**
 * Erase diggable cells under a brush, but only if the brush center is inside
 * the facing-bound dig sector. Each erased cell spends energy by hardness.
 */
export function digAt(
  world: TerrainWorld,
  body: MinerBody,
  energy: EnergySystem,
  wx: number,
  wy: number,
  brushOrOpts: number | DigOptions = DIG_BRUSH,
): DigResult {
  const opts: DigOptions = typeof brushOrOpts === "number" ? { brush: brushOrOpts } : brushOrOpts;
  const brush = opts.brush ?? DIG_BRUSH;
  const range = opts.range ?? DIG_RANGE;
  const maxCells = opts.maxCells ?? Infinity;

  const result: DigResult = {
    erased: [],
    rejectedOutOfSector: false,
    rejectedNoEnergy: false,
  };

  if (!pointInDigSector(wx, wy, body, range)) {
    result.rejectedOutOfSector = true;
    return result;
  }

  if (energy.isDepleted()) {
    result.rejectedNoEnergy = true;
    return result;
  }

  if (maxCells <= 0) return result;

  const r2 = brush * brush;
  const candidates: { i: number; j: number; cell: number; x: number; y: number; d2: number }[] = [];
  world.forCellsInRect(wx - brush, wy - brush, wx + brush, wy + brush, (i, j, cell) => {
    if (!isDiggable(cell)) return;
    const x = (i + 0.5) * CELL;
    const y = (j + 0.5) * CELL;
    const dx = x - wx;
    const dy = y - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 > r2) return;
    if (!pointInDigSector(x, y, body, range + brush * 0.25)) return;
    const mx = x - body.x;
    const my = y - body.y;
    if (mx * mx + my * my < (MINER_RADIUS - CELL * 0.2) ** 2) return;
    candidates.push({ i, j, cell, x, y, d2 });
  });

  // Nearest cells first so a tight budget still carves under the reticle.
  candidates.sort((a, b) => a.d2 - b.d2);

  for (const c of candidates) {
    if (result.erased.length >= maxCells) break;
    if (!energy.tryDigCell(c.cell)) {
      result.rejectedNoEnergy = energy.isDepleted();
      break;
    }
    if (world.setCell(c.i, c.j, 0)) {
      result.erased.push(c);
    }
  }
  return result;
}
