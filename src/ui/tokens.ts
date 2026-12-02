/**
 * GRAVIMINER v0.4 design tokens.
 * One source of truth for color, radius, space, type, and motion.
 * Visual language: original, flat, low-saturation, soft geometry.
 * Not a copy of any specific game or brand assets.
 */

export const FONT_STACK =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

export const FONT_MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

export function font(size: number, weight: 400 | 500 | 600 | 700 = 500): string {
  return `${weight} ${size}px ${FONT_STACK}`;
}

export function fontMono(size: number, weight: 400 | 500 | 600 = 500): string {
  return `${weight} ${size}px ${FONT_MONO}`;
}

export const Color = {
  page: "#E8E4DC",
  letterbox: "#E8E4DC",
  ink: "#2C2A28",
  inkMuted: "#6F6A64",
  inkFaint: "#9A948C",
  paper: "#F7F4EF",
  paperMuted: "#EDE8E0",
  paperGhost: "rgba(247, 244, 239, 0.88)",
  overlay: "rgba(28, 26, 24, 0.4)",
  overlayHeavy: "rgba(28, 26, 24, 0.55)",
  primary: "#C45C3E",
  primaryPressed: "#A84C34",
  primaryInk: "#FFF8F4",
  secondary: "rgba(247, 244, 239, 0.92)",
  secondaryPressed: "rgba(247, 244, 239, 1)",
  secondaryInk: "#2C2A28",
  selected: "#2C2A28",
  selectedInk: "#F7F4EF",
  energy: "#6EAB7A",
  energyLow: "#D46A5A",
  energyTrack: "rgba(44, 42, 40, 0.12)",
  hud: "rgba(247, 244, 239, 0.92)",
  hudInk: "#2C2A28",
  hint: "rgba(28, 26, 24, 0.82)",
  hintInk: "#F4F0EA",
  warn: "rgba(80, 28, 24, 0.88)",
  warnInk: "#FFE8E0",
  skyTop: "#C5D0DE",
  skyHorizon: "#E4D5C4",
  cave: "#2F2E2C",
  lamp: "#FFF6D0",
  lampOff: "#D8CBA8",
  sectorFill: "rgba(255, 236, 210, 0.1)",
  sectorActive: "rgba(255, 220, 160, 0.16)",
  sectorBlocked: "rgba(212, 106, 90, 0.14)",
  sectorStroke: "rgba(255, 244, 220, 0.35)",
  sectorStrokeActive: "rgba(255, 236, 200, 0.7)",
  sectorStrokeBlocked: "rgba(212, 106, 90, 0.7)",
  reticle: "rgba(255, 244, 220, 0.95)",
  reticleBlocked: "rgba(212, 106, 90, 0.95)",
  minerBody: "#F0D4B0",
  minerShade: "#E2C09A",
  minerSuit: "#7A9AAA",
  minerSuitDark: "#6A8898",
  minerHelm: "#E8C86A",
  minerHelmBand: "#D4B24A",
  minerEye: "#2C2A28",
  minerSmile: "#C47A68",
} as const;

export const Radius = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
} as const;

export const Space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const Type = {
  display: 50,
  title: 30,
  button: 17,
  buttonLg: 18,
  body: 15,
  caption: 13,
  micro: 11,
  hud: 13,
  hudLabel: 10,
  stat: 26,
  statLabel: 11,
} as const;

/** Motion durations in milliseconds. Keep these short and cheap. */
export const Motion = {
  pressMs: 80,
  fadeMs: 200,
  collectGrowMs: 80,
  collectShrinkMs: 140,
  collectScalePeak: 1.28,
} as const;

export const COLLECT_DURATION_S = (Motion.collectGrowMs + Motion.collectShrinkMs) / 1000;

/**
 * Scale of a collected crystal over its lifetime: brief grow, then a quick shrink to zero.
 * `age` and the returned timeline are in seconds.
 */
export function collectScaleAt(age: number, peak = Motion.collectScalePeak): number {
  const grow = Motion.collectGrowMs / 1000;
  const shrink = Motion.collectShrinkMs / 1000;
  if (age <= 0) return 1;
  if (age < grow) {
    const t = age / grow;
    const e = 1 - (1 - t) * (1 - t);
    return 1 + (peak - 1) * e;
  }
  const t = Math.min(1, (age - grow) / shrink);
  const e = t * t;
  return Math.max(0, peak * (1 - e));
}
