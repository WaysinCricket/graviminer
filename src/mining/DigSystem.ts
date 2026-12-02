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

export interface DigResult {
  erased: { i: number; j: number; cell: number; x: number; y: number }[];
  rejectedOutOfSector: boolean;
  rejectedNoEnergy: boolean;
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
  brush = DIG_BRUSH,
): DigResult {
  const result: DigResult = {
    erased: [],
    rejectedOutOfSector: false,
    rejectedNoEnergy: false,
  };

  if (!pointInDigSector(wx, wy, body)) {
    result.rejectedOutOfSector = true;
    return result;
  }

  if (energy.isDepleted()) {
    result.rejectedNoEnergy = true;
    return result;
  }

  const r2 = brush * brush;
  const candidates: { i: number; j: number; cell: number; x: number; y: number }[] = [];
  world.forCellsInRect(wx - brush, wy - brush, wx + brush, wy + brush, (i, j, cell) => {
    if (!isDiggable(cell)) return;
    const x = (i + 0.5) * CELL;
    const y = (j + 0.5) * CELL;
    const dx = x - wx;
    const dy = y - wy;
    if (dx * dx + dy * dy > r2) return;
    // Also require the cell itself to sit in the sector so the brush cannot
    // nibble around a tight cone.
    if (!pointInDigSector(x, y, body, DIG_RANGE + brush * 0.25)) return;
    // Don't carve into the miner's own occupancy — looks messy and can drop them.
    const mx = x - body.x;
    const my = y - body.y;
    if (mx * mx + my * my < (MINER_RADIUS - CELL * 0.2) ** 2) return;
    candidates.push({ i, j, cell, x, y });
  });

  for (const c of candidates) {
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
