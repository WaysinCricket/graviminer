import { VIEW_HEIGHT, VIEW_HEIGHT_MAX, VIEW_HEIGHT_MIN, VIEW_WIDTH } from "../game/constants";
import type { Phase } from "../game/GameState";
import type { QualityId } from "../game/quality";
import type { SafeArea } from "../platform/types";

export interface ViewLayout {
  scale: number;
  ox: number;
  oy: number;
  cssW: number;
  cssH: number;
  viewWidth: number;
  viewHeight: number;
  safe: SafeArea;
  /** Safe insets in view units. */
  safeView: SafeArea;
}

export type UiButtonId =
  | "play"
  | "resume"
  | "restart"
  | "pause"
  | "again"
  | "dig-left"
  | "dig-forward"
  | "dig-right"
  | "quality-low"
  | "quality-med"
  | "quality-high"
  | "perf-toggle"
  | "sfx-toggle";

export interface UiButton {
  id: UiButtonId;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export function computeLayout(
  cssW: number,
  cssH: number,
  safe: SafeArea = { top: 0, right: 0, bottom: 0, left: 0 },
): ViewLayout {
  const usableW = Math.max(200, cssW);
  const usableH = Math.max(200, cssH);
  let viewHeight = (VIEW_WIDTH * usableH) / usableW;
  viewHeight = Math.max(VIEW_HEIGHT_MIN, Math.min(VIEW_HEIGHT_MAX, viewHeight));
  const scale = Math.min(usableW / VIEW_WIDTH, usableH / viewHeight);
  const ox = (usableW - VIEW_WIDTH * scale) / 2;
  const oy = (usableH - viewHeight * scale) / 2;
  const safeView: SafeArea = {
    top: Math.max(0, (safe.top - oy) / scale),
    right: Math.max(0, (safe.right - ox) / scale),
    bottom: Math.max(0, (safe.bottom - oy) / scale),
    left: Math.max(0, (safe.left - ox) / scale),
  };
  return {
    scale,
    ox,
    oy,
    cssW,
    cssH,
    viewWidth: VIEW_WIDTH,
    viewHeight,
    safe,
    safeView,
  };
}

export function cssToView(
  layout: ViewLayout,
  cssX: number,
  cssY: number,
): { x: number; y: number; inside: boolean } {
  const x = (cssX - layout.ox) / layout.scale;
  const y = (cssY - layout.oy) / layout.scale;
  const inside =
    x >= 0 && y >= 0 && x <= layout.viewWidth && y <= layout.viewHeight;
  return { x, y, inside };
}

export function viewToWorld(
  cameraX: number,
  cameraY: number,
  vx: number,
  vy: number,
): { x: number; y: number } {
  return { x: vx + cameraX, y: vy + cameraY };
}

export function hitButton(buttons: UiButton[], vx: number, vy: number): UiButton | null {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i]!;
    if (vx >= b.x && vx <= b.x + b.w && vy >= b.y && vy <= b.y + b.h) return b;
  }
  return null;
}

export function layoutDigButtons(viewHeight: number, safeView: SafeArea): UiButton[] {
  const btnW = 114;
  const btnH = 72;
  const gap = 8;
  const total = btnW * 3 + gap * 2;
  let x = (VIEW_WIDTH - total) / 2;
  const y = viewHeight - safeView.bottom - btnH - 14;
  const ids: [UiButtonId, string][] = [
    ["dig-left", "左挖"],
    ["dig-forward", "前挖"],
    ["dig-right", "右挖"],
  ];
  return ids.map(([id, label]) => {
    const b: UiButton = { id, x, y, w: btnW, h: btnH, label };
    x += btnW + gap;
    return b;
  });
}

export function layoutMenuButtons(
  phase: Phase,
  viewHeight: number,
  safeView: SafeArea,
): UiButton[] {
  const cx = VIEW_WIDTH / 2;
  const midY = viewHeight * 0.48;
  if (phase === "title") {
    return [{ id: "play", x: cx - 110, y: Math.min(viewHeight - 220, 548), w: 220, h: 62, label: "PLAY" }];
  }
  if (phase === "paused") {
    return [
      { id: "resume", x: cx - 110, y: midY - 10, w: 220, h: 58, label: "RESUME" },
      { id: "restart", x: cx - 110, y: midY + 62, w: 220, h: 58, label: "RESTART" },
    ];
  }
  if (phase === "gameover") {
    return [{ id: "again", x: cx - 110, y: Math.min(viewHeight - 160, 560), w: 220, h: 62, label: "AGAIN" }];
  }
  const pauseSize = 48;
  return [
    {
      id: "pause",
      x: VIEW_WIDTH - 16 - pauseSize - safeView.right,
      y: 12 + safeView.top,
      w: pauseSize,
      h: pauseSize,
      label: "II",
    },
  ];
}

export function layoutQualityButtons(
  viewHeight: number,
  _safeView: SafeArea,
  _current: QualityId,
): UiButton[] {
  const y = Math.min(viewHeight * 0.48 + 140, viewHeight - 120);
  const w = 92;
  const gap = 8;
  const total = w * 3 + gap * 2;
  let x = (VIEW_WIDTH - total) / 2;
  const items: [UiButtonId, string][] = [
    ["quality-low", "省电"],
    ["quality-med", "均衡"],
    ["quality-high", "高清"],
  ];
  return items.map(([id, label]) => {
    const b: UiButton = { id, x, y, w, h: 40, label };
    x += w + gap;
    return b;
  });
}

export function layoutToggleButtons(viewHeight: number, phase: Phase): UiButton[] {
  if (phase !== "paused" && phase !== "title") return [];
  const y = Math.min(viewHeight * 0.48 + 190, viewHeight - 72);
  return [
    { id: "perf-toggle", x: 36, y, w: 150, h: 36, label: "PERF" },
    { id: "sfx-toggle", x: VIEW_WIDTH - 186, y, w: 150, h: 36, label: "SFX" },
  ];
}

export function allInteractiveButtons(
  phase: Phase,
  viewHeight: number,
  safeView: SafeArea,
  quality: QualityId,
): UiButton[] {
  const list = [...layoutMenuButtons(phase, viewHeight, safeView)];
  if (phase === "playing") list.push(...layoutDigButtons(viewHeight, safeView));
  if (phase === "paused" || phase === "title") {
    list.push(...layoutQualityButtons(viewHeight, safeView, quality));
    list.push(...layoutToggleButtons(viewHeight, phase));
  }
  return list;
}

export { VIEW_HEIGHT };
