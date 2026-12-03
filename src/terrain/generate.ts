import { CELL, SURFACE_Y, WORLD_CELLS_X } from "../game/constants";
import { depthMetersOfCell, themeStateAt, type BiomeId, type ThemeState } from "./biomes";
import { Cell } from "./materials";
import { fbmCylinder, hash2 } from "./noise";
import { wrapCellDelta, wrapCellX } from "../game/wrap";

const SURFACE_CELL = SURFACE_Y / CELL;

let surfaceCacheSeed = NaN;
const surfaceCache = new Float64Array(WORLD_CELLS_X);
const surfaceHas = new Uint8Array(WORLD_CELLS_X);

function nxy(i: number, j: number, seed: number, octaves: number, xs: number, ys: number): number {
  return fbmCylinder(i, j, seed, octaves, xs, ys, WORLD_CELLS_X);
}

function computeSurfaceCell(i: number, seed: number): number {
  return (
    SURFACE_CELL +
    (nxy(i, 1, seed, 4, 0.055, 2.2) - 0.5) * 24 +
    (nxy(i, 1, seed + 1, 2, 0.16, 0.7) - 0.5) * 6
  );
}

/** Cached per column: every cell in a chunk column shares the same surface height. */
export function surfaceCell(i: number, seed: number): number {
  const w = WORLD_CELLS_X;
  const ii = ((i % w) + w) % w;
  if (surfaceCacheSeed !== seed) {
    surfaceHas.fill(0);
    surfaceCacheSeed = seed;
  }
  const idx = Math.round(ii);
  if (Math.abs(ii - idx) < 1e-9 && idx >= 0 && idx < w) {
    if (surfaceHas[idx]) return surfaceCache[idx]!;
    const v = computeSurfaceCell(idx, seed);
    surfaceCache[idx] = v;
    surfaceHas[idx] = 1;
    return v;
  }
  return computeSurfaceCell(ii, seed);
}

export function clearSurfaceCache(): void {
  surfaceHas.fill(0);
  surfaceCacheSeed = NaN;
}

export function surfaceWorldY(x: number, seed: number): number {
  return surfaceCell(x / CELL, seed) * CELL;
}

function wormCave(i: number, j: number, seed: number, extra = false): boolean {
  const region = Math.floor(j / 72);
  const worms = extra ? 3 : 2;
  for (let w = 0; w < worms; w++) {
    const y0 = region * 72 + hash2(region, w + 13, seed + 99) * 72;
    const y1 = y0 + 48 + hash2(region, w + 15, seed + 99) * 56;
    if (j < y0 || j > y1) continue;
    const x0 = 10 + hash2(region, w, seed + 99) * (WORLD_CELLS_X - 20);
    const amp = 8 + hash2(region, w + 3, seed + 99) * 16;
    const phase = hash2(region, w + 7, seed + 99) * Math.PI * 2;
    const freq = 0.07 + hash2(region, w + 9, seed + 99) * 0.09;
    const thickness = (extra ? 2.6 : 2.1) + hash2(region, w + 11, seed + 99) * (extra ? 3.2 : 2.4);
    const cx = x0 + Math.sin((j - y0) * freq + phase) * amp;
    const dx = wrapCellDelta(i, cx);
    if (dx * dx <= thickness * thickness) return true;
  }
  return false;
}

function oreAt(
  i: number,
  j: number,
  depth: number,
  seed: number,
  widthScale: number,
  extraSparse: boolean,
): number {
  if (depth < 5) return Cell.Empty;
  const v = nxy(i, j, seed + 23, 4, 0.11, 0.09);
  const w = nxy(i, j, seed + 29, 3, 0.2, 0.18);
  const band = Math.abs(v - 0.5);
  let width = 0.034;
  if (depth > 50) width = 0.04;
  if (depth > 140) width = 0.048;
  width *= widthScale;
  if (extraSparse) width *= 0.35;
  if (band > width) return Cell.Empty;
  if (w < 0.38) return Cell.Empty;
  if (extraSparse && hash2(wrapCellX(i), j, seed + 41) < 0.55) return Cell.Empty;
  const t = hash2(wrapCellX(i), j, seed + 31);
  if (depth > 240 && t > 0.8 && w > 0.52) return Cell.OreCrystal;
  if (depth > 140 && t > 0.62) return Cell.OreGold;
  if (depth > 55 && t > 0.42) return Cell.OreSilver;
  return Cell.OreCopper;
}

function maybeExplosive(i: number, j: number, depth: number, seed: number): boolean {
  if (depth < 35) return false;
  const ii = wrapCellX(i);
  const t = hash2(ii, j, seed + 61);
  let p = 0.0045;
  if (depth > 120) p = 0.006;
  if (hash2(wrapCellX(i - 1), j, seed + 61) > 1 - p || hash2(ii, j - 1, seed + 61) > 1 - p) p *= 3;
  return t > 1 - p;
}

function maybeLoose(i: number, j: number, depth: number, seed: number, mat: number, allowed: number): number {
  if (allowed <= 0.02) return mat;
  if (mat !== Cell.Rock && mat !== Cell.HardRock) return mat;
  if (depth < 40) return mat;
  const ii = wrapCellX(i);
  const t = hash2(ii, j, seed + 53);
  let p = 0.045 * allowed;
  if (hash2(wrapCellX(i - 1), j, seed + 53) > 0.92 || hash2(ii, j - 1, seed + 53) > 0.92) p = 0.28 * allowed;
  if (t < 1 - p) return mat;
  return mat === Cell.HardRock ? Cell.LooseHardRock : Cell.LooseRock;
}

function hardbandCrackI(j: number, seed: number, bandIndex: number): number {
  const base = 12 + hash2(bandIndex, 3, seed + 91) * (WORLD_CELLS_X - 24);
  const wander =
    Math.sin(j * 0.13 + hash2(bandIndex, 5, seed + 91) * 10) * 7 +
    Math.sin(j * 0.05 + hash2(bandIndex, 7, seed + 91) * 6) * 4;
  return wrapCellX(Math.round(base + wander));
}

/** True when this cell sits on the guaranteed soft downward path through a hard-rock band. */
export function inHardbandCrack(i: number, j: number, seed: number, bandIndex: number): boolean {
  const c = hardbandCrackI(j, seed, bandIndex);
  return Math.abs(wrapCellDelta(i, c)) <= 2;
}

function hotCluster(i: number, j: number, depth: number, seed: number, blocked: boolean): boolean {
  if (blocked) return false;
  if (depth < 70) return false;
  const v = nxy(i, j, seed + 77, 3, 0.07, 0.07);
  const t = hash2(wrapCellX(i), j, seed + 79);
  return v > 0.7 && t > 0.28;
}

function pickThemeMaterial(i: number, j: number, depth: number, seed: number, state: ThemeState, base: number): number {
  const roll = hash2(wrapCellX(i), j, seed + 17);
  const useTheme = !state.inBlend || roll < state.mix;
  const id: BiomeId = useTheme ? state.id : state.other;
  if (id === "ice") return Cell.Ice;
  if (id === "mud") return Cell.Mud;
  if (id === "brittle") return Cell.Brittle;
  if (id === "bounce") return Cell.Bounce;
  if (id === "sand") return Cell.Sand;
  if (id === "hardband") {
    if (state.band && inHardbandCrack(i, j, seed, state.band.index)) {
      const g = hash2(wrapCellX(i), j, seed + 93);
      if (g > 0.78) return Cell.Empty;
      return g > 0.45 ? Cell.Soil : Cell.Clay;
    }
    return Cell.HardRock;
  }
  const looseAmt = state.id === "cave" || id === "cave" ? 0 : state.params.looseAllowed;
  return maybeLoose(i, j, depth, seed, base, looseAmt);
}

/** Deterministic cell generator. Same seed and coordinates always yield the same cell. */
export function generateCell(i: number, j: number, seed: number): number {
  const ii = wrapCellX(i);
  if (j < 0) return Cell.Empty;

  const surface = surfaceCell(ii, seed);
  if (j + 0.5 < surface) return Cell.Empty;

  const depth = j - surface;
  const depthM = depthMetersOfCell(j, surface);
  const state = themeStateAt(depthM, seed);

  if (depth > 5) {
    const caveA = nxy(ii, j, seed + 11, 5, 0.034, 0.038);
    const caveB = nxy(ii, j, seed + 13, 3, 0.09, 0.07);
    const thresholdA = 0.64 - Math.min(0.06, depth / 800) + state.params.caveThresholdAdjust;
    const honeycomb = state.params.caveThresholdAdjust < -0.05 ? nxy(ii, j, seed + 15, 3, 0.12, 0.11) : 0;
    const extraWorms = state.params.caveThresholdAdjust < -0.08;
    if (caveA > thresholdA || caveB > 0.74 || honeycomb > 0.58 || wormCave(ii, j, seed, extraWorms)) {
      return Cell.Empty;
    }
  }

  const mix = nxy(ii, j, seed + 17, 4, 0.08, 0.08);
  let mat: number = Cell.Soil;
  if (depth > 28 + mix * 18) mat = Cell.Clay;
  if (depth > 90 + mix * 36) mat = Cell.Rock;
  if (depth > 200 + mix * 55) mat = Cell.HardRock;
  if (mix < 0.26 && mat === Cell.Clay) mat = Cell.Soil;
  if (mix > 0.8 && mat === Cell.Soil && depth > 10) mat = Cell.Clay;
  if (mix < 0.22 && mat === Cell.Rock) mat = Cell.Clay;
  if (mix > 0.82 && mat === Cell.Rock) mat = Cell.HardRock;
  if (mix < 0.2 && mat === Cell.HardRock) mat = Cell.Rock;

  const hot = hotCluster(ii, j, depth, seed, state.hardbandExclusive);
  if (hot) mat = Cell.HotRock;

  mat = pickThemeMaterial(ii, j, depth, seed, state, mat);

  const widthScale = (hot ? 2.0 : 1) * state.params.oreWidthScale;
  const extraSparse = state.id === "mud" && state.mix > 0.5 && !hot;
  const ore = oreAt(ii, j, depth, seed, widthScale, extraSparse);
  if (ore !== Cell.Empty) return ore;
  if (!(state.id === "mud" && state.mix > 0.5) && maybeExplosive(ii, j, depth, seed)) return Cell.OreExplosive;
  return mat;
}
