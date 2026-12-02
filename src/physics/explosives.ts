import { CELL, EXPLOSIVE_CHAIN_DELAY, EXPLOSIVE_FUSE, EXPLOSIVE_IMPULSE, EXPLOSIVE_RADIUS } from "../game/constants";
import { Cell, isExplosiveOre, isOre } from "../terrain/materials";
import type { TerrainWorld } from "../terrain/TerrainWorld";
import { applyRadialImpulse, stepMiner } from "./collide";
import { MinerBody } from "./MinerBody";

export interface ExplosiveCharge {
  body: MinerBody;
  fuse: number;
  alive: boolean;
  pending: number;
}

export interface BlastResult {
  x: number;
  y: number;
  radius: number;
  carved: number;
  ores: { cell: number; x: number; y: number; i: number; j: number }[];
  chained: number;
}

export function spawnCharge(x: number, y: number, fuse = EXPLOSIVE_FUSE): ExplosiveCharge {
  const body = new MinerBody(x, y, CELL * 1.35, 0.7);
  body.vy = -8;
  return { body, fuse, alive: true, pending: 0 };
}

export function stepCharge(charge: ExplosiveCharge, world: TerrainWorld, dt: number): void {
  if (!charge.alive) return;
  stepMiner(charge.body, world, dt);
  if (charge.pending > 0) {
    charge.pending = Math.max(0, charge.pending - dt);
    if (charge.pending === 0) charge.fuse = 0;
  } else {
    charge.fuse -= dt;
  }
}

export function explodeAt(
  world: TerrainWorld,
  charges: ExplosiveCharge[],
  ox: number,
  oy: number,
  radius: number,
  bodies: MinerBody[],
  impulse = EXPLOSIVE_IMPULSE,
): BlastResult {
  const chainR = radius + CELL * 2;
  const chainR2 = chainR * chainR;
  const toChain: { x: number; y: number }[] = [];
  world.forCellsInRect(ox - chainR, oy - chainR, ox + chainR, oy + chainR, (i, j, cell) => {
    if (!isExplosiveOre(cell)) return;
    const x = (i + 0.5) * CELL;
    const y = (j + 0.5) * CELL;
    if ((x - ox) ** 2 + (y - oy) ** 2 > chainR2) return;
    if (world.setCell(i, j, Cell.Empty)) toChain.push({ x, y });
  });

  const ores: BlastResult["ores"] = [];
  world.forCellsInRect(ox - radius, oy - radius, ox + radius, oy + radius, (i, j, cell) => {
    if (!isOre(cell)) return;
    const x = (i + 0.5) * CELL;
    const y = (j + 0.5) * CELL;
    if ((x - ox) ** 2 + (y - oy) ** 2 > radius * radius) return;
    if (world.setCell(i, j, Cell.Empty)) ores.push({ cell, x, y, i, j });
  });
  const carved = world.carveCircle(ox, oy, radius, true) + ores.length;

  let chained = 0;
  for (const pos of toChain) {
    const spawned = spawnCharge(pos.x, pos.y, 0);
    spawned.pending = EXPLOSIVE_CHAIN_DELAY;
    spawned.fuse = EXPLOSIVE_FUSE;
    charges.push(spawned);
    chained++;
  }

  for (const c of charges) {
    if (!c.alive) continue;
    const dx = c.body.x - ox;
    const dy = c.body.y - oy;
    if (dx * dx + dy * dy <= chainR2 && !(Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4 && c.fuse <= 0)) {
      if (c.pending === 0 && c.fuse > EXPLOSIVE_CHAIN_DELAY) {
        c.pending = EXPLOSIVE_CHAIN_DELAY;
        chained++;
      }
    }
  }

  for (const b of bodies) applyRadialImpulse(b, ox, oy, radius, impulse);

  return { x: ox, y: oy, radius, carved, ores, chained };
}

export function detonateDue(
  world: TerrainWorld,
  charges: ExplosiveCharge[],
  bodies: MinerBody[],
): BlastResult[] {
  const blasts: BlastResult[] = [];
  for (const c of charges) {
    if (!c.alive) continue;
    if (c.pending > 0) continue;
    if (c.fuse > 0) continue;
    c.alive = false;
    const r = explodeAt(world, charges, c.body.x, c.body.y, EXPLOSIVE_RADIUS, bodies);
    blasts.push(r);
  }
  return blasts;
}

export function pruneCharges(charges: ExplosiveCharge[]): ExplosiveCharge[] {
  return charges.filter((c) => c.alive);
}

export function nudgeCharges(charges: ExplosiveCharge[], x: number, y: number, strength = 80): void {
  for (const c of charges) {
    if (!c.alive) continue;
    const dx = c.body.x - x;
    const dy = c.body.y - y;
    const d = Math.hypot(dx, dy);
    if (d > 36 || d < 1e-4) continue;
    c.body.vx += (dx / d) * strength * c.body.invMass;
    c.body.vy += (dy / d) * strength * c.body.invMass;
  }
}
