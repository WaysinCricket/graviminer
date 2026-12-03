import {
  HARDBAND_THICKNESS_MAX,
  HARDBAND_THICKNESS_MIN,
  THEME_BLEND_METERS,
  THEME_GAP_MAX,
  THEME_GAP_MIN,
  THEME_THICKNESS_MAX,
  THEME_THICKNESS_MIN,
} from "../game/constants";
import { hash2 } from "./noise";

export type BiomeId =
  | "normal"
  | "ice"
  | "mud"
  | "brittle"
  | "magnet"
  | "hardband"
  | "cave"
  | "sand"
  | "bounce";

export const THEME_CYCLE: Exclude<BiomeId, "normal">[] = [
  "ice",
  "mud",
  "cave",
  "magnet",
  "bounce",
  "brittle",
  "hardband",
  "sand",
];

export interface ThemeBand {
  start: number;
  end: number;
  id: Exclude<BiomeId, "normal">;
  index: number;
}

export interface ThemeParams {
  /** 0..1 amount of the dominant theme versus the other / normal side. */
  mix: number;
  oreWidthScale: number;
  caveThresholdAdjust: number;
  magnet: number;
  brittle: number;
  slump: number;
  bounce: number;
  looseAllowed: number;
}

export interface ThemeState {
  id: BiomeId;
  other: BiomeId;
  mix: number;
  inBlend: boolean;
  band: ThemeBand | null;
  params: ThemeParams;
  /** True when this stretch is a hard-rock band or its blend, so hot-rock clusters stay out. */
  hardbandExclusive: boolean;
}

function gapAt(index: number, seed: number): number {
  return THEME_GAP_MIN + hash2(index, 17, seed + 71) * (THEME_GAP_MAX - THEME_GAP_MIN);
}

function thicknessAt(index: number, seed: number): number {
  if (themeId(index) === "hardband") {
    return HARDBAND_THICKNESS_MIN + hash2(index, 19, seed + 71) * (HARDBAND_THICKNESS_MAX - HARDBAND_THICKNESS_MIN);
  }
  return THEME_THICKNESS_MIN + hash2(index, 19, seed + 71) * (THEME_THICKNESS_MAX - THEME_THICKNESS_MIN);
}

function themeId(index: number): Exclude<BiomeId, "normal"> {
  return THEME_CYCLE[((index % THEME_CYCLE.length) + THEME_CYCLE.length) % THEME_CYCLE.length]!;
}

function blendWidth(band: ThemeBand): number {
  const half = (band.end - band.start) * 0.3;
  return Math.max(4, Math.min(THEME_BLEND_METERS, half));
}

/** Walk bands in depth-meter space. Enough for any reasonable run plus a lookahead. */
export function iterateThemeBands(seed: number, until: number): ThemeBand[] {
  const out: ThemeBand[] = [];
  let cursor = 0;
  const limit = Math.max(until, 0) + THEME_BLEND_METERS + THEME_GAP_MAX + THEME_THICKNESS_MAX;
  for (let n = 0; n < 80; n++) {
    const start = cursor + gapAt(n, seed);
    const end = start + thicknessAt(n, seed);
    out.push({ start, end, id: themeId(n), index: n });
    if (start > limit) break;
    cursor = end;
  }
  return out;
}

/** Deterministic theme bands measured in depth meters (same units as Game.depthMeters). */
export function themeBandAt(depthMeters: number, seed: number): ThemeBand | null {
  if (depthMeters < 0) return null;
  for (const band of iterateThemeBands(seed, depthMeters)) {
    if (depthMeters < band.start) return null;
    if (depthMeters < band.end) return band;
  }
  return null;
}

export function biomeAtDepthMeters(depthMeters: number, seed: number): BiomeId {
  return themeBandAt(depthMeters, seed)?.id ?? "normal";
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

const NORMAL_PARAMS: ThemeParams = {
  mix: 0,
  oreWidthScale: 1,
  caveThresholdAdjust: 0,
  magnet: 0,
  brittle: 0,
  slump: 0,
  bounce: 0,
  looseAllowed: 1,
};

function themeBaseParams(id: BiomeId): ThemeParams {
  switch (id) {
    case "ice":
      return { ...NORMAL_PARAMS, mix: 1, oreWidthScale: 1, looseAllowed: 0 };
    case "mud":
      return { ...NORMAL_PARAMS, mix: 1, oreWidthScale: 0.35, looseAllowed: 0 };
    case "brittle":
      return { ...NORMAL_PARAMS, mix: 1, brittle: 1, oreWidthScale: 1, looseAllowed: 0.25 };
    case "magnet":
      return { ...NORMAL_PARAMS, mix: 1, magnet: 1, oreWidthScale: 0.8, looseAllowed: 1 };
    case "hardband":
      return { ...NORMAL_PARAMS, mix: 1, oreWidthScale: 0.7, caveThresholdAdjust: 0.04, looseAllowed: 0 };
    case "cave":
      return { ...NORMAL_PARAMS, mix: 1, caveThresholdAdjust: -0.16, oreWidthScale: 1, looseAllowed: 0 };
    case "sand":
      return { ...NORMAL_PARAMS, mix: 1, slump: 1, oreWidthScale: 0.9, looseAllowed: 0 };
    case "bounce":
      return { ...NORMAL_PARAMS, mix: 1, bounce: 1, oreWidthScale: 1, looseAllowed: 0.35 };
    default:
      return { ...NORMAL_PARAMS };
  }
}

function lerpParams(a: ThemeParams, b: ThemeParams, t: number): ThemeParams {
  const u = clamp(t, 0, 1);
  const lerp = (x: number, y: number) => x + (y - x) * u;
  return {
    mix: clamp(lerp(a.mix, b.mix), 0, 1),
    oreWidthScale: clamp(lerp(a.oreWidthScale, b.oreWidthScale), 0.3, 1.4),
    caveThresholdAdjust: clamp(lerp(a.caveThresholdAdjust, b.caveThresholdAdjust), -0.2, 0.05),
    magnet: clamp(lerp(a.magnet, b.magnet), 0, 1),
    brittle: clamp(lerp(a.brittle, b.brittle), 0, 1),
    slump: clamp(lerp(a.slump, b.slump), 0, 1),
    bounce: clamp(lerp(a.bounce, b.bounce), 0, 1),
    looseAllowed: clamp(lerp(a.looseAllowed, b.looseAllowed), 0, 1),
  };
}

/**
 * Theme plus a short parameter blend at each edge. Mix is 1 in the band core
 * and fades toward the neighboring (usually normal) stretch.
 */
export function themeStateAt(depthMeters: number, seed: number): ThemeState {
  const bands = iterateThemeBands(seed, depthMeters);
  let current: ThemeBand | null = null;
  let prev: ThemeBand | null = null;
  let next: ThemeBand | null = null;
  for (const band of bands) {
    if (band.end <= depthMeters) prev = band;
    else if (band.start <= depthMeters && depthMeters < band.end) current = band;
    else if (band.start > depthMeters) {
      next = band;
      break;
    }
  }

  let id: BiomeId = "normal";
  let other: BiomeId = "normal";
  let mix = 0;
  let inBlend = false;
  let band: ThemeBand | null = current;

  if (current) {
    const w = blendWidth(current);
    const into = depthMeters - current.start;
    const out = current.end - depthMeters;
    id = current.id;
    other = "normal";
    if (into < w) {
      mix = into / w;
      inBlend = true;
    } else if (out < w) {
      mix = out / w;
      inBlend = true;
    } else {
      mix = 1;
    }
  } else {
    let best = 0;
    let near: ThemeBand | null = null;
    if (prev) {
      const w = blendWidth(prev);
      const dist = depthMeters - prev.end;
      if (dist >= 0 && dist < w) {
        best = 1 - dist / w;
        near = prev;
      }
    }
    if (next) {
      const w = blendWidth(next);
      const dist = next.start - depthMeters;
      if (dist >= 0 && dist < w) {
        const m = 1 - dist / w;
        if (m > best) {
          best = m;
          near = next;
        }
      }
    }
    if (near && best > 0) {
      id = near.id;
      other = "normal";
      mix = best;
      inBlend = true;
      band = near;
    }
  }

  const params = lerpParams(NORMAL_PARAMS, themeBaseParams(id), mix);
  params.mix = mix;
  const hardbandExclusive = id === "hardband" && mix > 0.02;
  return { id: mix > 0 ? id : "normal", other, mix, inBlend, band, params, hardbandExclusive };
}

/** Depth in meters from a column surface cell and a cell row j. */
export function depthMetersOfCell(j: number, surfaceCellY: number): number {
  return (j - surfaceCellY) / 3;
}

export function biomeLabel(id: BiomeId): string {
  switch (id) {
    case "ice":
      return "冰晶层";
    case "mud":
      return "软泥层";
    case "brittle":
      return "脆晶层";
    case "magnet":
      return "磁铁层";
    case "hardband":
      return "硬岩夹层";
    case "cave":
      return "空洞层";
    case "sand":
      return "流沙层";
    case "bounce":
      return "回弹层";
    default:
      return "";
  }
}

export function themeHudLabel(state: ThemeState): string {
  if (state.inBlend && state.mix > 0.08 && state.mix < 0.92) return "过渡带";
  return biomeLabel(state.id);
}
