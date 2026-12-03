import { wrapCellX } from "../game/wrap";
import {
  CELL,
  DIG_BRUSH,
  DIG_CENTER_COST_SCALE,
  DIG_CENTER_RADIUS,
  DIG_HALF_ANGLE,
  DIG_RANGE,
  DIG_TUNNEL_RADIUS,
  MINER_RADIUS,
} from "../game/constants";
import type { MinerBody } from "../physics/MinerBody";
import { Cell, digCost, isDiggable } from "../terrain/materials";
import type { TerrainWorld } from "../terrain/TerrainWorld";
import type { EnergySystem } from "./EnergySystem";

export type DigLane = -1 | 0 | 1;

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

/** Unit facing for a hold-to-dig lane, still bound to the miner's angle. */
export function laneFacing(body: MinerBody, lane: DigLane): { fx: number; fy: number; ang: number } {
  const ang = body.angle + lane * DIG_HALF_ANGLE * 0.9;
  return { fx: Math.sin(ang), fy: Math.cos(ang), ang };
}

export function laneRadius(lane: DigLane): number {
  return lane === 0 ? DIG_CENTER_RADIUS : DIG_TUNNEL_RADIUS;
}

/** Miner-local forward half-plane, inclusive of the facing equator (dot >= 0). */
export function inForwardHalfPlane(px: number, py: number, body: MinerBody): boolean {
  return (px - body.x) * body.facingX + (py - body.y) * body.facingY >= 0;
}

export function laneCostScale(lane: DigLane): number {
  return lane === 0 ? DIG_CENTER_COST_SCALE : 1;
}

export interface LaneChannel {
  fx: number;
  fy: number;
  px: number;
  py: number;
  ox: number;
  oy: number;
  ang: number;
  radius: number;
  range: number;
  halfAngle: number;
}

/**
 * Shared lane geometry used by carving, the HUD indicator, and SoftlockDetector.
 * The center lane is a near-to-far stadium of radius DIG_CENTER_RADIUS,
 * clipped to the miner's forward half-plane (dot >= 0). Side lanes keep the
 * narrower offset tunnel and facing cone, which already sit in that half-plane.
 */
export function laneChannel(
  body: MinerBody,
  lane: DigLane,
  range = DIG_RANGE,
  radius?: number,
): LaneChannel {
  const { fx, fy, ang } = laneFacing(body, lane);
  const px = -fy;
  const py = fx;
  const r = radius ?? laneRadius(lane);
  const offset = lane === 0 ? 0 : MINER_RADIUS * 0.4;
  const ox = body.x + px * lane * offset;
  const oy = body.y + py * lane * offset;
  // Center channel stays wide, but never covers the rear half-plane.
  const halfAngle = lane === 0 ? Math.PI / 2 : DIG_HALF_ANGLE * 1.05;
  return { fx, fy, px, py, ox, oy, ang, radius: r, range, halfAngle };
}

/** Slack so cell centers just outside the exact radius still count, identically in dig and query. */
const CHANNEL_SLACK = CELL;

/**
 * Rounded-head wide channel (or side-lane tunnel): a stadium along the
 * facing segment, plus the side-lane facing cone.
 */
export function pointInLaneChannel(
  wx: number,
  wy: number,
  body: MinerBody,
  lane: DigLane,
  range = DIG_RANGE,
  radius?: number,
): boolean {
  const ch = laneChannel(body, lane, range, radius);
  const r = ch.radius + CHANNEL_SLACK;
  const dx = wx - ch.ox;
  const dy = wy - ch.oy;
  const along = dx * ch.fx + dy * ch.fy;
  const perp = dx * ch.px + dy * ch.py;
  if (along < -r) return false;
  if (along > ch.range + r) return false;
  let inside: boolean;
  if (along < 0) {
    inside = dx * dx + dy * dy <= r * r;
  } else if (along > ch.range) {
    const cap = along - ch.range;
    inside = cap * cap + perp * perp <= r * r;
  } else {
    inside = Math.abs(perp) <= r;
  }
  if (!inside) return false;
  const mdx = wx - body.x;
  const mdy = wy - body.y;
  const mdist = Math.hypot(mdx, mdy);
  if (mdist < MINER_RADIUS - CELL * 0.15) return false;
  if (mdist > 1e-6) {
    const dot = (mdx * ch.fx + mdy * ch.fy) / mdist;
    if (dot < Math.cos(ch.halfAngle)) return false;
  }
  // Same miner-local clip for every consumer: hit tests, query, and the reticle.
  if (!inForwardHalfPlane(wx, wy, body)) return false;
  return true;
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

function emptyResult(): DigResult {
  return { erased: [], rejectedOutOfSector: false, rejectedNoEnergy: false };
}

function cellKey(i: number, j: number): number {
  return ((j + 0x100000) << 12) | (wrapCellX(i) + 0x800);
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

  const result = emptyResult();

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

interface LaneCandidate {
  i: number;
  j: number;
  cell: number;
  x: number;
  y: number;
  score: number;
}

function collectLaneCandidates(
  world: TerrainWorld,
  body: MinerBody,
  lane: DigLane,
  range: number,
  tunnelR: number,
): LaneCandidate[] {
  const ch = laneChannel(body, lane, range, tunnelR);
  const reach = range + ch.radius + CHANNEL_SLACK;
  const candidates: LaneCandidate[] = [];
  world.forCellsInRect(ch.ox - reach, ch.oy - reach, ch.ox + reach, ch.oy + reach, (i, j, cell) => {
    if (!isDiggable(cell)) return;
    const x = (i + 0.5) * CELL;
    const y = (j + 0.5) * CELL;
    if (!pointInLaneChannel(x, y, body, lane, range, tunnelR)) return;
    const mdx = x - body.x;
    const mdy = y - body.y;
    const mdist = Math.hypot(mdx, mdy);
    const dx = x - ch.ox;
    const dy = y - ch.oy;
    const along = dx * ch.fx + dy * ch.fy;
    const perp = dx * ch.px + dy * ch.py;
    const radial = mdist - MINER_RADIUS;
    const support = radial < CELL * 3;
    const under = mdy > 0;
    // Center lane: clear residual supports on both sides of the body first,
    // then advance near-to-far. Side lanes keep the previous preference.
    const beside =
      lane === 0 && mdist < MINER_RADIUS + ch.radius && Math.abs(perp) > MINER_RADIUS * 0.3;
    const score =
      lane === 0
        ? radial + along * 0.2 - (beside ? 14 : 0) - (support ? 8 : 0) - (support && under ? 4 : 0)
        : radial + Math.abs(perp) * 0.2 - (support ? 10 : 0) - (support && under ? 5 : 0);
    candidates.push({ i, j, cell, x, y, score });
  });
  return candidates;
}

function seedOpenCells(world: TerrainWorld, body: MinerBody): Set<number> {
  const open = new Set<number>();
  const seedR = MINER_RADIUS + CELL * 2;
  world.forCellsInRect(body.x - seedR, body.y - seedR, body.x + seedR, body.y + seedR, (i, j, cell) => {
    if (cell === Cell.Bedrock) return;
    const x = (i + 0.5) * CELL;
    const y = (j + 0.5) * CELL;
    const d = Math.hypot(x - body.x, y - body.y);
    if (d > seedR) return;
    // The miner's volume and already-open cells seed the continuous tunnel.
    if (d <= MINER_RADIUS + CELL * 0.25 || cell === Cell.Empty) {
      open.add(cellKey(i, j));
    }
  });
  // Guarantee a seed even if the loop above missed (miner mid-cell).
  open.add(cellKey(Math.floor(body.x / CELL), Math.floor(body.y / CELL)));
  return open;
}

/**
 * Hold-to-dig from the miner's body edge, near to far, in a facing-bound lane.
 * Only cells 4-connected to the open space around the miner are carved, so
 * the stroke cannot punch a mid-air hole. The center button carves a rounded
 * wide channel; side buttons keep a narrower tunnel. Supporting soil beside
 * and below the body is preferred so leftover shoulders are cleared first.
 */
export function digFromBody(
  world: TerrainWorld,
  body: MinerBody,
  energy: EnergySystem,
  lane: DigLane,
  opts: DigOptions = {},
): DigResult {
  const range = opts.range ?? DIG_RANGE;
  const tunnelR = opts.brush ?? laneRadius(lane);
  const maxCells = opts.maxCells ?? Infinity;
  const result = emptyResult();
  const costScale = laneCostScale(lane);

  if (energy.isDepleted()) {
    result.rejectedNoEnergy = true;
    return result;
  }
  if (maxCells <= 0) return result;

  const candidates = collectLaneCandidates(world, body, lane, range, tunnelR);

  if (candidates.length === 0) {
    result.rejectedOutOfSector = true;
    return result;
  }

  candidates.sort((a, b) => a.score - b.score);

  const open = seedOpenCells(world, body);

  const taken = new Set<number>();
  let remaining = maxCells;
  let progressed = true;
  while (remaining > 0 && progressed) {
    progressed = false;
    for (const c of candidates) {
      if (remaining <= 0) break;
      const k = cellKey(c.i, c.j);
      if (taken.has(k)) continue;
      const adj =
        open.has(cellKey(c.i - 1, c.j)) ||
        open.has(cellKey(c.i + 1, c.j)) ||
        open.has(cellKey(c.i, c.j - 1)) ||
        open.has(cellKey(c.i, c.j + 1));
      if (!adj) continue;
      if (!energy.tryDigCell(c.cell, costScale)) {
        result.rejectedNoEnergy = energy.isDepleted();
        remaining = 0;
        break;
      }
      if (world.setCell(c.i, c.j, 0)) {
        result.erased.push(c);
        taken.add(k);
        open.add(k);
        remaining--;
        progressed = true;
      } else {
        taken.add(k);
      }
    }
  }

  if (result.erased.length === 0 && !result.rejectedNoEnergy) {
    result.rejectedOutOfSector = candidates.length === 0;
  }
  return result;
}

/** Aim point for HUD: nearest supporting / nearest soil in this lane. */
export function laneAimPoint(
  world: TerrainWorld,
  body: MinerBody,
  lane: DigLane,
  range = DIG_RANGE,
): { x: number; y: number } {
  const { fx, fy } = laneFacing(body, lane);
  const edge = MINER_RADIUS + CELL;
  const startX = body.x + fx * edge;
  const startY = body.y + fy * edge;
  const step = CELL;
  const max = range;
  for (let d = 0; d <= max; d += step) {
    const x = startX + fx * d;
    const y = startY + fy * d;
    const i = Math.floor(x / CELL);
    const j = Math.floor(y / CELL);
    const cell = world.peekCell(i, j);
    if (cell !== undefined && isDiggable(cell)) return { x, y };
  }
  return { x: startX + fx * (MINER_RADIUS * 0.4), y: startY + fy * (MINER_RADIUS * 0.4) };
}

export interface LegalDigQuery {
  /** True if any of the three hold-to-dig lanes or a swipe in the sector can afford a legal cell. */
  hasLegal: boolean;
  /** Cheapest affordable legal dig, or Infinity if none. */
  cheapestCost: number;
  /** Affordable swipe-reachable diggable cells in the facing sector. */
  swipeCells: number;
  /** Affordable immediately-reachable cells for left / forward / right lanes. */
  laneCells: [number, number, number];
}

/**
 * Read-only: can the miner legally dig with the three lane buttons or a swipe,
 * and is remaining energy enough to pay for at least one such cell?
 * Does not modify terrain or spend energy.
 */
export function queryLegalDig(
  world: TerrainWorld,
  body: MinerBody,
  energy: EnergySystem,
): LegalDigQuery {
  const budget = energy.energy;
  const scale = energy.costScale ?? 1;
  let cheapest = Infinity;
  let swipeCells = 0;

  const swipe = collectSwipeCandidates(world, body);
  for (const c of swipe) {
    const cost = digCost(c.cell) * scale;
    if (cost > 0 && cost <= budget + 1e-10) {
      swipeCells++;
      if (cost < cheapest) cheapest = cost;
    }
  }

  const laneCells: [number, number, number] = [0, 0, 0];
  const lanes: DigLane[] = [-1, 0, 1];
  for (let i = 0; i < lanes.length; i++) {
    const lane = lanes[i]!;
    const reachable = collectLaneStartCandidates(world, body, lane);
    const extra = laneCostScale(lane);
    let n = 0;
    for (const c of reachable) {
      const cost = digCost(c.cell) * scale * extra;
      if (cost > 0 && cost <= budget + 1e-10) {
        n++;
        if (cost < cheapest) cheapest = cost;
      }
    }
    laneCells[i] = n;
  }

  return {
    hasLegal: swipeCells > 0 || laneCells[0] > 0 || laneCells[1] > 0 || laneCells[2] > 0,
    cheapestCost: cheapest,
    swipeCells,
    laneCells,
  };
}

function collectSwipeCandidates(
  world: TerrainWorld,
  body: MinerBody,
  brush = DIG_BRUSH,
  range = DIG_RANGE,
): { i: number; j: number; cell: number }[] {
  const reach = range + brush;
  const out: { i: number; j: number; cell: number }[] = [];
  const inner2 = (MINER_RADIUS - CELL * 0.2) ** 2;
  world.forCellsInRect(body.x - reach, body.y - reach, body.x + reach, body.y + reach, (i, j, cell) => {
    if (!isDiggable(cell)) return;
    const x = (i + 0.5) * CELL;
    const y = (j + 0.5) * CELL;
    const mdx = x - body.x;
    const mdy = y - body.y;
    if (mdx * mdx + mdy * mdy < inner2) return;
    if (!pointInDigSector(x, y, body, range + brush * 0.25)) return;
    out.push({ i, j, cell });
  });
  return out;
}

/**
 * Immediately-reachable (open-adjacent) cells in a lane. Same geometry as
 * `digFromBody`; read-only. Exported so tests can assert consistency.
 */
export function collectLaneStartCandidates(
  world: TerrainWorld,
  body: MinerBody,
  lane: DigLane,
  range = DIG_RANGE,
  tunnelR = laneRadius(lane),
): { i: number; j: number; cell: number; x: number; y: number }[] {
  const candidates = collectLaneCandidates(world, body, lane, range, tunnelR);
  if (candidates.length === 0) return [];

  const open = seedOpenCells(world, body);

  return candidates.filter((c) => {
    return (
      open.has(cellKey(c.i - 1, c.j)) ||
      open.has(cellKey(c.i + 1, c.j)) ||
      open.has(cellKey(c.i, c.j - 1)) ||
      open.has(cellKey(c.i, c.j + 1))
    );
  });
}
