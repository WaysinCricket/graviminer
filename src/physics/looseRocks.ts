import { CELL, LOOSE_MAX_BODIES, LOOSE_MAX_CELLS, LOOSE_SMASH_SPEED } from "../game/constants";
import { wrapCellX } from "../game/wrap";
import { Cell, isLoose, isSolid } from "../terrain/materials";
import type { TerrainWorld } from "../terrain/TerrainWorld";
import { stepMiner } from "./collide";
import { MinerBody } from "./MinerBody";

export interface LooseRock {
  body: MinerBody;
  cell: number;
  cells: number;
  smashCool: number;
}

function key(i: number, j: number): number {
  return ((j + 0x100000) << 12) | (wrapCellX(i) + 0x800);
}

function neighbors(i: number, j: number): [number, number][] {
  return [
    [i - 1, j],
    [i + 1, j],
    [i, j - 1],
    [i, j + 1],
  ];
}

/**
 * After a carve, any small loose-rock component that no longer touches
 * anchored (non-loose) solid becomes an independent circle body.
 * Oversized or over-cap pieces are simply erased (dust), not simulated.
 */
export function releaseUnsupportedLoose(
  world: TerrainWorld,
  seeds: { i: number; j: number }[],
  existing: LooseRock[],
  cap = LOOSE_MAX_BODIES,
): { rocks: LooseRock[]; droppedCells: number; overflowed: number } {
  const rocks: LooseRock[] = [];
  let droppedCells = 0;
  let overflowed = 0;
  const visited = new Set<number>();
  const starts: { i: number; j: number }[] = [];
  const seen = new Set<number>();
  for (const s of seeds) {
    for (const [i, j] of [[s.i, s.j], ...neighbors(s.i, s.j)]) {
      const k = key(i, j);
      if (seen.has(k)) continue;
      seen.add(k);
      starts.push({ i, j });
    }
  }

  for (const start of starts) {
    const startCell = world.peekCell(start.i, start.j);
    if (startCell === undefined || !isLoose(startCell)) continue;
    const sk = key(start.i, start.j);
    if (visited.has(sk)) continue;

    const stack = [start];
    const component: { i: number; j: number; cell: number }[] = [];
    let supported = false;
    let overflow = false;
    const local = new Set<number>();

    while (stack.length) {
      const cur = stack.pop()!;
      const k = key(cur.i, cur.j);
      if (local.has(k)) continue;
      local.add(k);
      const cell = world.getCell(cur.i, cur.j);
      if (!isLoose(cell)) {
        if (isSolid(cell)) supported = true;
        continue;
      }
      component.push({ i: cur.i, j: cur.j, cell });
      if (component.length > LOOSE_MAX_CELLS + 8) {
        overflow = true;
        break;
      }
      for (const [ni, nj] of neighbors(cur.i, cur.j)) stack.push({ i: ni, j: nj });
    }
    for (const k of local) visited.add(k);
    if (supported || component.length === 0) continue;

    const tooBig = overflow || component.length > LOOSE_MAX_CELLS;
    const atCap = existing.length + rocks.length >= cap;
    for (const c of component) world.setCell(c.i, c.j, Cell.Empty);
    droppedCells += component.length;
    if (tooBig || atCap) {
      overflowed += component.length;
      continue;
    }
    rocks.push(rockFromCells(component));
  }
  return { rocks, droppedCells, overflowed };
}

function rockFromCells(component: { i: number; j: number; cell: number }[]): LooseRock {
  let sx = 0;
  let sy = 0;
  let hard = 0;
  for (const c of component) {
    sx += (c.i + 0.5) * CELL;
    sy += (c.j + 0.5) * CELL;
    if (c.cell === Cell.LooseHardRock) hard++;
  }
  const n = component.length;
  const x = sx / n;
  const y = sy / n;
  const radius = Math.max(CELL * 1.2, Math.sqrt(n / Math.PI) * CELL * 1.15);
  const mass = 0.45 + n * 0.18;
  const body = new MinerBody(x, y, radius, mass);
  const cell = hard * 2 >= n ? Cell.LooseHardRock : Cell.LooseRock;
  return { body, cell, cells: n, smashCool: 0 };
}

export function stepLooseRock(rock: LooseRock, world: TerrainWorld, dt: number): number {
  const speed0 = Math.hypot(rock.body.vx, rock.body.vy);
  stepMiner(rock.body, world, dt);
  rock.smashCool = Math.max(0, rock.smashCool - dt);
  if (rock.smashCool > 0) return 0;
  const speed = Math.hypot(rock.body.vx, rock.body.vy);
  const impact = Math.max(speed0, speed);
  if (!rock.body.grounded || impact < LOOSE_SMASH_SPEED) return 0;
  const r = Math.min(rock.body.radius * 0.85, CELL * 4);
  const carved = world.carveCircle(rock.body.x, rock.body.y + rock.body.radius * 0.6, r, true);
  rock.smashCool = 0.18;
  rock.body.vy *= 0.45;
  return carved;
}

export function pruneRocks(rocks: LooseRock[], worldY: number, limit = 900): LooseRock[] {
  return rocks.filter((r) => Math.abs(r.body.y - worldY) < limit);
}
