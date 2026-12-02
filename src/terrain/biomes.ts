import { THEME_GAP_MAX, THEME_GAP_MIN, THEME_THICKNESS_MAX, THEME_THICKNESS_MIN } from "../game/constants";
import { hash2 } from "./noise";

export type BiomeId = "normal" | "ice" | "mud";

export interface ThemeBand {
  start: number;
  end: number;
  id: BiomeId;
  index: number;
}

function gapAt(index: number, seed: number): number {
  return THEME_GAP_MIN + hash2(index, 17, seed + 71) * (THEME_GAP_MAX - THEME_GAP_MIN);
}

function thicknessAt(index: number, seed: number): number {
  return THEME_THICKNESS_MIN + hash2(index, 19, seed + 71) * (THEME_THICKNESS_MAX - THEME_THICKNESS_MIN);
}

function themeId(index: number): BiomeId {
  return index % 2 === 0 ? "ice" : "mud";
}

/** Deterministic theme bands measured in depth meters (same units as Game.depthMeters). */
export function themeBandAt(depthMeters: number, seed: number): ThemeBand | null {
  if (depthMeters < 0) return null;
  let cursor = 0;
  for (let n = 0; n < 80; n++) {
    const start = cursor + gapAt(n, seed);
    const end = start + thicknessAt(n, seed);
    if (depthMeters < start) return null;
    if (depthMeters < end) return { start, end, id: themeId(n), index: n };
    cursor = end;
  }
  return null;
}

export function biomeAtDepthMeters(depthMeters: number, seed: number): BiomeId {
  return themeBandAt(depthMeters, seed)?.id ?? "normal";
}

/** Depth in meters from a column surface cell and a cell row j. */
export function depthMetersOfCell(j: number, surfaceCellY: number): number {
  return (j - surfaceCellY) / 3;
}

export function biomeLabel(id: BiomeId): string {
  if (id === "ice") return "冰晶层";
  if (id === "mud") return "软泥层";
  return "";
}
