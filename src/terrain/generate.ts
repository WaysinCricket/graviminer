import { CELL, SURFACE_Y, WALL_CELLS, WORLD_CELLS_X } from "../game/constants";
import { biomeAtDepthMeters, depthMetersOfCell } from "./biomes";
import { Cell } from "./materials";
import { fbm, hash2 } from "./noise";

const SURFACE_CELL = SURFACE_Y / CELL;

let surfaceCacheSeed = NaN;
const surfaceCache = new Float64Array(WORLD_CELLS_X);
const surfaceHas = new Uint8Array(WORLD_CELLS_X);

function computeSurfaceCell(i: number, seed: number): number {
  return (
    SURFACE_CELL +
    (fbm(i * 0.055, 2.2, seed, 4) - 0.5) * 24 +
    (fbm(i * 0.16, 0.7, seed + 1, 2) - 0.5) * 6
  );
}

/** Cached per column: every cell in a chunk column shares the same surface height. */
export function surfaceCell(i: number, seed: number): number {
  if (i < 0 || i >= WORLD_CELLS_X) return computeSurfaceCell(i, seed);
  if (surfaceCacheSeed !== seed) {
    surfaceHas.fill(0);
    surfaceCacheSeed = seed;
  }
  if (surfaceHas[i]) return surfaceCache[i]!;
  const v = computeSurfaceCell(i, seed);
  surfaceCache[i] = v;
  surfaceHas[i] = 1;
  return v;
}

export function clearSurfaceCache(): void {
  surfaceHas.fill(0);
  surfaceCacheSeed = NaN;
}

export function surfaceWorldY(x: number, seed: number): number {
  return surfaceCell(x / CELL, seed) * CELL;
}

function wormCave(i: number, j: number, seed: number): boolean {
  const region = Math.floor(j / 72);
  for (let w = 0; w < 2; w++) {
    const y0 = region * 72 + hash2(region, w + 13, seed + 99) * 72;
    const y1 = y0 + 48 + hash2(region, w + 15, seed + 99) * 56;
    if (j < y0 || j > y1) continue;
    const x0 = 10 + hash2(region, w, seed + 99) * (WORLD_CELLS_X - 20);
    const amp = 8 + hash2(region, w + 3, seed + 99) * 16;
    const phase = hash2(region, w + 7, seed + 99) * Math.PI * 2;
    const freq = 0.07 + hash2(region, w + 9, seed + 99) * 0.09;
    const thickness = 2.1 + hash2(region, w + 11, seed + 99) * 2.4;
    const cx = x0 + Math.sin((j - y0) * freq + phase) * amp;
    const dx = i - cx;
    if (dx * dx <= thickness * thickness) return true;
  }
  return false;
}

function oreAt(i: number, j: number, depth: number, seed: number, sparse: boolean): number {
  if (depth < 5) return Cell.Empty;
  const v = fbm(i * 0.11, j * 0.09, seed + 23, 4);
  const w = fbm(i * 0.2, j * 0.18, seed + 29, 3);
  const band = Math.abs(v - 0.5);
  let width = 0.034;
  if (depth > 50) width = 0.04;
  if (depth > 140) width = 0.048;
  if (sparse) width *= 0.35;
  if (band > width) return Cell.Empty;
  if (w < 0.38) return Cell.Empty;
  if (sparse && hash2(i, j, seed + 41) < 0.55) return Cell.Empty;
  const t = hash2(i, j, seed + 31);
  if (depth > 240 && t > 0.8 && w > 0.52) return Cell.OreCrystal;
  if (depth > 140 && t > 0.62) return Cell.OreGold;
  if (depth > 55 && t > 0.42) return Cell.OreSilver;
  return Cell.OreCopper;
}

function maybeExplosive(i: number, j: number, depth: number, seed: number): boolean {
  if (depth < 35) return false;
  const t = hash2(i, j, seed + 61);
  // Rare singles, sometimes a 2-cell cluster if a neighbor would also qualify.
  let p = 0.0045;
  if (depth > 120) p = 0.006;
  if (hash2(i - 1, j, seed + 61) > 1 - p || hash2(i, j - 1, seed + 61) > 1 - p) p *= 3;
  return t > 1 - p;
}

function maybeLoose(i: number, j: number, depth: number, seed: number, mat: number): number {
  if (mat !== Cell.Rock && mat !== Cell.HardRock) return mat;
  if (depth < 40) return mat;
  const t = hash2(i, j, seed + 53);
  let p = 0.045;
  // Grow small patches from a neighbor so pieces stay compact.
  if (hash2(i - 1, j, seed + 53) > 0.92 || hash2(i, j - 1, seed + 53) > 0.92) p = 0.28;
  if (t < 1 - p) return mat;
  return mat === Cell.HardRock ? Cell.LooseHardRock : Cell.LooseRock;
}

/** Deterministic cell generator. Same seed and coordinates always yield the same cell. */
export function generateCell(i: number, j: number, seed: number): number {
  if (i < WALL_CELLS || i >= WORLD_CELLS_X - WALL_CELLS) return Cell.Bedrock;
  if (j < 0) return Cell.Empty;

  const surface = surfaceCell(i, seed);
  if (j + 0.5 < surface) return Cell.Empty;

  const depth = j - surface;

  if (depth > 5) {
    const caveA = fbm(i * 0.034, j * 0.038, seed + 11, 5);
    const caveB = fbm(i * 0.09 + 10, j * 0.07, seed + 13, 3);
    const thresholdA = 0.64 - Math.min(0.06, depth / 800);
    if (caveA > thresholdA || caveB > 0.74 || wormCave(i, j, seed)) {
      return Cell.Empty;
    }
  }

  const depthM = depthMetersOfCell(j, surface);
  const biome = biomeAtDepthMeters(depthM, seed);

  const mix = fbm(i * 0.08, j * 0.08, seed + 17, 4);
  let mat: number = Cell.Soil;
  if (depth > 28 + mix * 18) mat = Cell.Clay;
  if (depth > 90 + mix * 36) mat = Cell.Rock;
  if (depth > 200 + mix * 55) mat = Cell.HardRock;
  if (mix < 0.26 && mat === Cell.Clay) mat = Cell.Soil;
  if (mix > 0.8 && mat === Cell.Soil && depth > 10) mat = Cell.Clay;
  if (mix < 0.22 && mat === Cell.Rock) mat = Cell.Clay;
  if (mix > 0.82 && mat === Cell.Rock) mat = Cell.HardRock;
  if (mix < 0.2 && mat === Cell.HardRock) mat = Cell.Rock;

  if (biome === "ice") {
    mat = Cell.Ice;
  } else if (biome === "mud") {
    mat = Cell.Mud;
  } else {
    mat = maybeLoose(i, j, depth, seed, mat);
  }

  const ore = oreAt(i, j, depth, seed, biome === "mud");
  if (ore !== Cell.Empty) return ore;
  if (biome !== "mud" && maybeExplosive(i, j, depth, seed)) return Cell.OreExplosive;
  return mat;
}
