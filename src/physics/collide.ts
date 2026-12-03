import {
  BOUNCE_FRICTION,
  BOUNCE_RESTITUTION,
  BOUNCE_SOFT_RESTITUTION,
  BOUNCE_SOFT_SPEED,
  CELL,
  CONTACT_ITERATIONS,
  CONTACT_SLOP,
  CORRECTION_PERCENT,
  ICE_FRICTION,
  MINER_FRICTION,
  MINER_RESTITUTION,
  POSE_ASSIST_DONE_ANGLE,
} from "../game/constants";
import { isBlocking } from "../terrain/blocking";
import { isBounce, isIce } from "../terrain/materials";
import type { TerrainWorld } from "../terrain/TerrainWorld";
import type { MinerBody } from "./MinerBody";
import { ContourCache } from "./contourCache";
import type { Segment } from "./marchingSquares";

export interface Contact {
  nx: number;
  ny: number;
  pen: number;
  px: number;
  py: number;
}

const caches = new WeakMap<TerrainWorld, ContourCache>();

export function contourCacheFor(world: TerrainWorld): ContourCache {
  let cache = caches.get(world);
  if (!cache) {
    cache = new ContourCache();
    caches.set(world, cache);
  }
  return cache;
}

const velA = { x: 0, y: 0 };
const velB = { x: 0, y: 0 };
const contactPool: Contact[] = [];

function circleSegmentInto(
  cx: number,
  cy: number,
  r: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  out: Contact,
): boolean {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  let t = 0;
  if (len2 > 1e-8) {
    t = ((cx - ax) * abx + (cy - ay) * aby) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
  }
  const qx = ax + abx * t;
  const qy = ay + aby * t;
  const dx = cx - qx;
  const dy = cy - qy;
  const dist2 = dx * dx + dy * dy;
  if (dist2 > r * r) return false;
  let dist = Math.sqrt(dist2);
  let nx: number;
  let ny: number;
  if (dist < 1e-6) {
    const sx = -aby;
    const sy = abx;
    const sl = Math.hypot(sx, sy) || 1;
    nx = sx / sl;
    ny = sy / sl;
    dist = 0;
  } else {
    nx = dx / dist;
    ny = dy / dist;
  }
  out.nx = nx;
  out.ny = ny;
  out.pen = r - dist;
  out.px = qx;
  out.py = qy;
  return true;
}

function nearestEmptyCell(
  world: TerrainWorld,
  x: number,
  y: number,
  maxR = 32,
): { x: number; y: number } | null {
  const i0 = Math.floor(x / CELL);
  const j0 = Math.floor(y / CELL);
  if (!isBlocking(world, i0, j0)) {
    return { x, y };
  }
  let best: { x: number; y: number; d2: number } | null = null;
  for (let r = 1; r <= maxR; r++) {
    for (let dj = -r; dj <= r; dj++) {
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        if (isBlocking(world, i0 + di, j0 + dj)) continue;
        const cx = (i0 + di + 0.5) * CELL;
        const cy = (j0 + dj + 0.5) * CELL;
        const d2 = (cx - x) * (cx - x) + (cy - y) * (cy - y);
        if (!best || d2 < best.d2) best = { x: cx, y: cy, d2 };
      }
    }
    if (best) break;
  }
  return best;
}

function escapeIfBuried(body: MinerBody, world: TerrainWorld): void {
  if (!world.isBlockingWorld(body.x, body.y)) return;
  const target = nearestEmptyCell(world, body.x, body.y);
  if (!target) {
    body.y -= body.radius * 2;
    return;
  }
  const dx = target.x - body.x;
  const dy = target.y - body.y;
  const len = Math.hypot(dx, dy) || 1;
  body.x = target.x;
  body.y = target.y;
  body.vx += (dx / len) * 20;
  body.vy += (dy / len) * 20;
}

export function frictionAtContact(world: TerrainWorld, c: Contact): number {
  const i = Math.floor((c.px - c.nx * 1.2) / CELL);
  const j = Math.floor((c.py - c.ny * 1.2) / CELL);
  const cell = world.getCell(i, j);
  if (isIce(cell)) return ICE_FRICTION;
  if (isBounce(cell)) return BOUNCE_FRICTION;
  return MINER_FRICTION;
}

export function restitutionAtContact(world: TerrainWorld, c: Contact, vn: number): number {
  const i = Math.floor((c.px - c.nx * 1.2) / CELL);
  const j = Math.floor((c.py - c.ny * 1.2) / CELL);
  if (!isBounce(world.getCell(i, j))) return MINER_RESTITUTION;
  if (vn > -BOUNCE_SOFT_SPEED) return Math.min(BOUNCE_RESTITUTION, BOUNCE_SOFT_RESTITUTION);
  return BOUNCE_RESTITUTION;
}

function resolveContact(body: MinerBody, c: Contact, world: TerrainWorld): { friction: number; bounce: boolean } {
  const friction = frictionAtContact(world, c);
  const cell = world.getCell(Math.floor((c.px - c.nx * 1.2) / CELL), Math.floor((c.py - c.ny * 1.2) / CELL));
  const bounce = isBounce(cell);
  const { nx, ny } = c;
  const correction = Math.max(c.pen - CONTACT_SLOP, 0) * CORRECTION_PERCENT;
  body.x += nx * correction;
  body.y += ny * correction;

  const px = c.px;
  const py = c.py;
  const vel = body.velocityAtInto(px, py, velA);
  const vn = vel.x * nx + vel.y * ny;
  if (vn < 0) {
    const rx = px - body.x;
    const ry = py - body.y;
    const rCrossN = ry * nx - rx * ny;
    const inv = body.invMass + rCrossN * rCrossN * body.invInertia;
    const restitution = restitutionAtContact(world, c, vn);
    const jn = (-(1 + restitution) * vn) / (inv || 1);
    body.applyImpulse(jn * nx, jn * ny, px, py);

    const vel2 = body.velocityAtInto(px, py, velB);
    let tx = vel2.x - (vel2.x * nx + vel2.y * ny) * nx;
    let ty = vel2.y - (vel2.x * nx + vel2.y * ny) * ny;
    const tlen = Math.hypot(tx, ty);
    if (tlen > 1e-6) {
      tx /= tlen;
      ty /= tlen;
      const vt = vel2.x * tx + vel2.y * ty;
      const rCrossT = ry * tx - rx * ty;
      const invT = body.invMass + rCrossT * rCrossT * body.invInertia;
      let jt = -vt / (invT || 1);
      const maxF = Math.abs(jn) * friction;
      if (jt > maxF) jt = maxF;
      else if (jt < -maxF) jt = -maxF;
      body.applyImpulse(jt * tx, jt * ty, px, py);
    }
  }
  return { friction, bounce };
}

function gatherContacts(
  body: MinerBody,
  segments: Segment[],
  length: number,
  into: Contact[],
): number {
  let n = 0;
  const r = body.radius;
  for (let i = 0; i < length; i++) {
    const s = segments[i]!;
    let c = into[n] ?? contactPool[n];
    if (!c) {
      c = { nx: 0, ny: 0, pen: 0, px: 0, py: 0 };
      contactPool[n] = c;
    }
    if (circleSegmentInto(body.x, body.y, r, s.ax, s.ay, s.bx, s.by, c)) {
      into[n] = c;
      n++;
    }
  }
  return n;
}

function isTilted(body: MinerBody): boolean {
  return Math.abs(Math.atan2(Math.sin(body.angle), Math.cos(body.angle))) > POSE_ASSIST_DONE_ANGLE;
}

/**
 * Collide the miner circle against a local marching-squares contour of the mask.
 * The contour is cached and versioned so iterations (and still frames) reuse it.
 */
export function collideMiner(
  body: MinerBody,
  world: TerrainWorld,
  dt: number,
): Contact[] {
  escapeIfBuried(body, world);

  const cache = contourCacheFor(world);
  const contacts: Contact[] = [];
  let lastCount = 0;
  body.grounded = false;
  let icy = false;
  let bouncy = false;

  for (let iter = 0; iter < CONTACT_ITERATIONS; iter++) {
    const pad = body.radius + CELL * 2;
    const packed = cache.get(world, body.x - pad, body.y - pad, body.x + pad, body.y + pad);
    const count = gatherContacts(body, packed.segments, packed.length, contacts);
    lastCount = count;
    if (count === 0) break;

    let gnx = 0;
    let gny = 0;
    for (let i = 0; i < count; i++) {
      const c = contacts[i]!;
      const hit = resolveContact(body, c, world);
      if (hit.friction <= ICE_FRICTION + 1e-6) icy = true;
      if (hit.bounce) bouncy = true;
      if (c.ny < -0.2) body.grounded = true;
      gnx += c.nx;
      gny += c.ny;
    }

    if (count >= 3) {
      const speed = Math.hypot(body.vx, body.vy);
      if (speed < 40) {
        body.vx *= 0.7;
        body.vy *= 0.7;
        // Narrow-channel linear damping must not cancel pose-assist Δω, or
        // an inverted miner in a tight pocket (or bounce/ice squeeze) stays
        // inverted for a long time.
        if (!isTilted(body)) body.omega *= 0.7;
        const gl = Math.hypot(gnx, gny);
        if (gl > 0.1) {
          body.x += (gnx / gl) * 0.35;
          body.y += (gny / gl) * 0.35;
        }
      }
    }
  }

  body.icy = icy;
  const tilted = isTilted(body);
  if (body.grounded && !icy) {
    const speed = Math.hypot(body.vx, body.vy);
    // A tilted miner may be under pose-assist torque. The rest-snap would
    // zero the tiny per-step Δω and the rolling vx that friction produces,
    // so the flip would stall. Upright rest still snaps as before.
    if (!tilted) {
      if (speed < 10 && Math.abs(body.omega) < 0.6) {
        body.vx *= 0.5;
        body.vy *= 0.5;
        body.omega *= 0.5;
      }
      if (speed < 2.5 && Math.abs(body.omega) < 0.2) {
        body.vx = 0;
        body.vy = 0;
        body.omega = 0;
      }
    }
  } else if (body.grounded && icy) {
    // Ice should stay slippery: only a very light settle, no hard snap to rest.
    // Pose assist already no-ops on ice, so tumbling there stays natural.
    const speed = Math.hypot(body.vx, body.vy);
    if (speed < 1.2 && Math.abs(body.omega) < 0.08) {
      body.vx *= 0.9;
      body.vy *= 0.9;
    }
  } else if (body.grounded && bouncy) {
    // Low restitution should decay, then a firm linear snap so softlock
    // stillness can fire. Do not zero omega while inverted: pose assist
    // still runs on bounce (it is not treated as ice).
    const speed = Math.hypot(body.vx, body.vy);
    if (speed < 3 && Math.abs(body.omega) < 0.15) {
      body.vx *= 0.6;
      body.vy *= 0.6;
      if (!tilted) body.omega *= 0.6;
    }
    if (speed < 1.4 && Math.abs(body.omega) < 0.08) {
      body.vx = 0;
      body.vy = 0;
      if (!tilted) body.omega = 0;
    }
  }

  void dt;
  return contacts.slice(0, lastCount);
}

export function stepMiner(
  body: MinerBody,
  world: TerrainWorld,
  dt: number,
  gravity?: number,
): Contact[] {
  body.integrate(dt, gravity);
  return collideMiner(body, world, dt);
}

/** Separate and bounce two circle bodies. Used for charges, loose rock, and the miner. */
export function resolveCircleCircle(
  a: MinerBody,
  b: MinerBody,
  restitution = 0.12,
  friction = 0.25,
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const minDist = a.radius + b.radius;
  const dist2 = dx * dx + dy * dy;
  if (dist2 > minDist * minDist || dist2 < 1e-10) return false;
  const dist = Math.sqrt(dist2);
  const nx = dx / dist;
  const ny = dy / dist;
  const pen = minDist - dist;
  const inv = a.invMass + b.invMass || 1;
  const corr = (pen * CORRECTION_PERCENT) / inv;
  a.x -= nx * corr * a.invMass;
  a.y -= ny * corr * a.invMass;
  b.x += nx * corr * b.invMass;
  b.y += ny * corr * b.invMass;

  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    const jn = (-(1 + restitution) * vn) / inv;
    a.vx -= jn * nx * a.invMass;
    a.vy -= jn * ny * a.invMass;
    b.vx += jn * nx * b.invMass;
    b.vy += jn * ny * b.invMass;
    let tx = rvx - vn * nx;
    let ty = rvy - vn * ny;
    const tlen = Math.hypot(tx, ty);
    if (tlen > 1e-6) {
      tx /= tlen;
      ty /= tlen;
      const vt = rvx * tx + rvy * ty;
      let jt = -vt / inv;
      const maxF = Math.abs(jn) * friction;
      if (jt > maxF) jt = maxF;
      else if (jt < -maxF) jt = -maxF;
      a.vx -= jt * tx * a.invMass;
      a.vy -= jt * ty * a.invMass;
      b.vx += jt * tx * b.invMass;
      b.vy += jt * ty * b.invMass;
    }
  }
  return true;
}

export function applyRadialImpulse(
  body: MinerBody,
  ox: number,
  oy: number,
  radius: number,
  impulse: number,
): number {
  const dx = body.x - ox;
  const dy = body.y - oy;
  const dist = Math.hypot(dx, dy);
  const reach = radius + body.radius;
  if (dist > reach || dist < 1e-6) return 0;
  const falloff = 1 - dist / reach;
  const mag = impulse * falloff;
  const nx = dx / dist;
  const ny = dy / dist;
  body.vx += nx * mag * body.invMass;
  body.vy += ny * mag * body.invMass;
  body.omega += (nx * 0.15 - ny * 0.1) * mag * body.invInertia;
  return mag;
}
