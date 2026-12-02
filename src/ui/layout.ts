import { VIEW_HEIGHT, VIEW_HEIGHT_MAX, VIEW_HEIGHT_MIN, VIEW_WIDTH } from "../game/constants";
import type { Phase } from "../game/GameState";
import type { QualityId } from "../game/quality";
import type { SafeArea } from "../platform/types";
import { Space } from "./tokens";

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
  | "settings"
  | "settings-back"
  | "dig-left"
  | "dig-forward"
  | "dig-right"
  | "quality-low"
  | "quality-med"
  | "quality-high"
  | "perf-toggle"
  | "sfx-toggle"
  | "haptics-toggle"
  | "debug-toggle"
  | "abandon"
  | "softlock-dismiss"
  | "daily";

export interface UiButton {
  id: UiButtonId;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export interface LayoutBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextSlot {
  x: number;
  y: number;
  align: "left" | "center" | "right";
}

export interface HudLayout {
  box: LayoutBox;
  energy: LayoutBox;
  depth: TextSlot;
  score: TextSlot;
}

export interface ScreenLayout {
  content: LayoutBox;
  buttons: UiButton[];
  title?: TextSlot;
  subtitle?: TextSlot;
  tagline?: TextSlot;
  highScore?: TextSlot;
  credits?: TextSlot;
  studio?: TextSlot;
  hud?: HudLayout;
  score?: TextSlot;
  depth?: TextSlot;
  resonance?: TextSlot;
  blast?: TextSlot;
  daily?: TextSlot;
  replay?: LayoutBox;
}

const PAD = Space.lg;
const GAP = Space.md;
const COL_W = 248;
const PRIMARY_H = 56;
const SECONDARY_H = 48;
const TOGGLE_H = 44;
const DIG_H = 84;
const PAUSE_SIZE = 44;
const HUD_H = 56;

export const LABELS = {
  play: "开始游戏",
  settings: "设置",
  resume: "继续",
  restart: "重新开始",
  again: "再来一次",
  back: "返回",
  pause: "II",
  digLeft: "左挖",
  digForward: "前挖",
  digRight: "右挖",
  qualityLow: "省电",
  qualityMed: "均衡",
  qualityHigh: "高清",
  quality: "画质",
  sfx: "音效",
  haptics: "震动",
  perf: "性能",
  debug: "碰撞",
  energy: "能量",
  depth: "深度",
  score: "分数",
  paused: "已暂停",
  gameover: "能量耗尽",
  gameoverTrapped: "无法脱困",
  gameoverAbandoned: "本局已结束",
  gameoverEnergySub: "这一轮到此为止。",
  gameoverTrappedSub: "矿工已卡住，本局结束。",
  gameoverAbandonedSub: "你结束了这一轮。",
  abandon: "结束本局",
  keepTrying: "继续尝试",
  trappedHint: "无法脱困",
  stuckHint: "没有进展，要结束本局吗？",
  noEnergy: "能量不足",
  digHint: "滑动矿灯，或按住 左挖 / 前挖 / 右挖",
  digBlocked: "在矿灯光束内挖掘",
  daily: "每日矿脉",
  resonance: "最高共振",
  blast: "最大坍塌 / 爆破",
  replay: "最佳瞬间",
  dailyBest: "今日最佳",
  ice: "冰晶层",
  mud: "软泥层",
} as const;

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

export function contentBox(viewHeight: number, safeView: SafeArea, pad: number = PAD): LayoutBox {
  return {
    x: pad + safeView.left,
    y: pad + safeView.top,
    w: VIEW_WIDTH - pad * 2 - safeView.left - safeView.right,
    h: viewHeight - pad * 2 - safeView.top - safeView.bottom,
  };
}

export function cssToView(
  layout: ViewLayout,
  cssX: number,
  cssY: number,
): { x: number; y: number; inside: boolean } {
  const x = (cssX - layout.ox) / layout.scale;
  const y = (cssY - layout.oy) / layout.scale;
  const inside = x >= 0 && y >= 0 && x <= layout.viewWidth && y <= layout.viewHeight;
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

export function buttonsOverlap(a: UiButton, b: UiButton): boolean {
  return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
}

export function buttonInsideView(b: UiButton, viewHeight: number, slop = 0.5): boolean {
  return b.x >= -slop && b.y >= -slop && b.x + b.w <= VIEW_WIDTH + slop && b.y + b.h <= viewHeight + slop;
}

function colWidth(area: LayoutBox): number {
  return Math.min(COL_W, area.w);
}

function fitGap(areaH: number, heights: number[], preferred = GAP, minGap = 6): number {
  if (heights.length <= 1) return preferred;
  const sum = heights.reduce((a, b) => a + b, 0);
  const leftover = areaH - sum;
  const gap = leftover / (heights.length - 1);
  if (gap >= preferred) return preferred;
  return Math.max(minGap, gap);
}

/** Place a column of buttons from the bottom of `area` upward, horizontally centered. */
export function columnFromBottom(
  area: LayoutBox,
  specs: { id: UiButtonId; label: string; h: number }[],
  gap = GAP,
  width = colWidth(area),
): UiButton[] {
  const heights = specs.map((s) => s.h);
  const g = fitGap(area.h, heights, gap);
  const buttons: UiButton[] = [];
  let y = area.y + area.h;
  for (let i = specs.length - 1; i >= 0; i--) {
    const s = specs[i]!;
    y -= s.h;
    const x = area.x + (area.w - width) / 2;
    buttons.push({ id: s.id, x, y, w: width, h: s.h, label: s.label });
    y -= g;
  }
  buttons.reverse();
  return buttons;
}

export function rowAt(
  area: LayoutBox,
  y: number,
  specs: { id: UiButtonId; label: string }[],
  h: number,
  gap = 8,
): UiButton[] {
  const n = specs.length;
  const g = gap;
  const w = (area.w - g * (n - 1)) / n;
  return specs.map((s, i) => ({
    id: s.id,
    x: area.x + i * (w + g),
    y,
    w,
    h,
    label: s.label,
  }));
}

export function layoutDigButtons(viewHeight: number, safeView: SafeArea): UiButton[] {
  const area = contentBox(viewHeight, safeView, 12);
  const y = area.y + area.h - DIG_H;
  return rowAt(
    area,
    y,
    [
      { id: "dig-left", label: LABELS.digLeft },
      { id: "dig-forward", label: LABELS.digForward },
      { id: "dig-right", label: LABELS.digRight },
    ],
    DIG_H,
    10,
  );
}

export interface LayoutFlags {
  quality: QualityId;
  sfxOn: boolean;
  hapticsOn: boolean;
  showPerf: boolean;
  debugCollision: boolean;
}

const defaultFlags: LayoutFlags = {
  quality: "med",
  sfxOn: true,
  hapticsOn: true,
  showPerf: false,
  debugCollision: false,
};

export function layoutScreen(
  phase: Phase,
  viewHeight: number,
  safeView: SafeArea,
  flags: LayoutFlags = defaultFlags,
): ScreenLayout {
  const content = contentBox(viewHeight, safeView);
  if (phase === "title") return layoutTitle(content, viewHeight);
  if (phase === "settings") return layoutSettings(content, flags);
  if (phase === "paused") return layoutPaused(content, viewHeight);
  if (phase === "gameover") return layoutGameOver(content, viewHeight);
  return layoutPlaying(content, viewHeight, safeView);
}

function layoutTitle(content: LayoutBox, _viewHeight: number): ScreenLayout {
  const creditH = 36;
  const buttonArea: LayoutBox = { ...content, h: Math.max(PRIMARY_H + SECONDARY_H + GAP, content.h - creditH) };
  const buttons = columnFromBottom(buttonArea, [
    { id: "play", label: LABELS.play, h: PRIMARY_H },
    { id: "daily", label: LABELS.daily, h: SECONDARY_H },
    { id: "settings", label: LABELS.settings, h: SECONDARY_H },
  ]);
  const bottom = buttons[0] ? buttons[0].y - 24 : content.y + content.h * 0.5;
  const cx = VIEW_WIDTH / 2;
  // Display type is ~50px; keep the kicker clearly above the wordmark.
  const titleY = content.y + 96;
  const creditY = content.y + content.h - 8;
  return {
    content,
    buttons,
    tagline: { x: cx, y: titleY - 58, align: "center" },
    title: { x: cx, y: titleY, align: "center" },
    subtitle: { x: cx, y: titleY + 36, align: "center" },
    highScore: { x: cx, y: Math.min(titleY + 70, bottom - 8), align: "center" },
    credits: { x: cx, y: creditY - 14, align: "center" },
    studio: { x: cx, y: creditY, align: "center" },
  };
}

function layoutSettings(content: LayoutBox, _flags: LayoutFlags): ScreenLayout {
  const qualityY = content.y + 88;
  const quality = rowAt(
    content,
    qualityY,
    [
      { id: "quality-low", label: LABELS.qualityLow },
      { id: "quality-med", label: LABELS.qualityMed },
      { id: "quality-high", label: LABELS.qualityHigh },
    ],
    TOGGLE_H,
    8,
  );
  const width = colWidth(content);
  const restSpecs: { id: UiButtonId; label: string; h: number }[] = [
    { id: "sfx-toggle", label: LABELS.sfx, h: TOGGLE_H },
    { id: "haptics-toggle", label: LABELS.haptics, h: TOGGLE_H },
    { id: "perf-toggle", label: LABELS.perf, h: TOGGLE_H },
    { id: "debug-toggle", label: LABELS.debug, h: TOGGLE_H },
    { id: "settings-back", label: LABELS.back, h: SECONDARY_H },
  ];
  const rest: UiButton[] = [];
  let y = qualityY + TOGGLE_H + GAP + 8;
  const x = content.x + (content.w - width) / 2;
  for (const s of restSpecs) {
    rest.push({ id: s.id, x, y, w: width, h: s.h, label: s.label });
    y += s.h + GAP;
  }
  return {
    content,
    buttons: [...quality, ...rest],
    title: { x: VIEW_WIDTH / 2, y: content.y + 24, align: "center" },
    subtitle: { x: VIEW_WIDTH / 2, y: content.y + 52, align: "center" },
  };
}

function layoutPaused(content: LayoutBox, _viewHeight: number): ScreenLayout {
  const topReserve = 112;
  const buttonArea: LayoutBox = {
    ...content,
    y: content.y + topReserve,
    h: Math.max(0, content.h - topReserve),
  };
  const buttons = columnFromBottom(buttonArea, [
    { id: "resume", label: LABELS.resume, h: PRIMARY_H },
    { id: "restart", label: LABELS.restart, h: SECONDARY_H },
    { id: "abandon", label: LABELS.abandon, h: SECONDARY_H },
    { id: "settings", label: LABELS.settings, h: SECONDARY_H },
  ]);
  return {
    content,
    buttons,
    title: { x: VIEW_WIDTH / 2, y: content.y + 48, align: "center" },
    subtitle: { x: VIEW_WIDTH / 2, y: content.y + 84, align: "center" },
  };
}

/** In-run prompt shown after 8s of unsuccessful attempts. */
export function layoutSoftlockPrompt(viewHeight: number, safeView: SafeArea): UiButton[] {
  const content = contentBox(viewHeight, safeView);
  const digs = layoutDigButtons(viewHeight, safeView);
  const digTop = digs[0]?.y ?? content.y + content.h;
  const width = colWidth(content);
  const x = content.x + (content.w - width) / 2;
  const bottom = digTop - 16;
  const dismiss: UiButton = {
    id: "softlock-dismiss",
    x,
    y: bottom - SECONDARY_H,
    w: width,
    h: SECONDARY_H,
    label: LABELS.keepTrying,
  };
  const abandon: UiButton = {
    id: "abandon",
    x,
    y: dismiss.y - GAP - PRIMARY_H,
    w: width,
    h: PRIMARY_H,
    label: LABELS.abandon,
  };
  return [abandon, dismiss];
}

function layoutGameOver(content: LayoutBox, _viewHeight: number): ScreenLayout {
  const buttons = columnFromBottom(content, [{ id: "again", label: LABELS.again, h: PRIMARY_H }]);
  const cx = VIEW_WIDTH / 2;
  const titleY = content.y + 36;
  const againY = buttons[0]?.y ?? content.y + content.h;
  const statsBottom = titleY + 210;
  const replayH = Math.max(72, Math.min(120, againY - 28 - statsBottom));
  const replayY = againY - 16 - replayH;
  return {
    content,
    buttons,
    title: { x: cx, y: titleY, align: "center" },
    subtitle: { x: cx, y: titleY + 32, align: "center" },
    score: { x: cx - 70, y: titleY + 96, align: "center" },
    depth: { x: cx + 70, y: titleY + 96, align: "center" },
    resonance: { x: cx - 70, y: titleY + 148, align: "center" },
    blast: { x: cx + 70, y: titleY + 148, align: "center" },
    highScore: { x: cx, y: Math.min(titleY + 188, replayY - 10), align: "center" },
    daily: { x: cx, y: Math.min(titleY + 210, replayY - 10), align: "center" },
    replay: { x: content.x + 16, y: replayY, w: content.w - 32, h: replayH },
    credits: { x: cx, y: againY - 8, align: "center" },
  };
}

function layoutPlaying(content: LayoutBox, viewHeight: number, safeView: SafeArea): ScreenLayout {
  const digs = layoutDigButtons(viewHeight, safeView);
  const pause: UiButton = {
    id: "pause",
    x: content.x + content.w - PAUSE_SIZE,
    y: content.y,
    w: PAUSE_SIZE,
    h: PAUSE_SIZE,
    label: LABELS.pause,
  };
  const hudBox: LayoutBox = {
    x: content.x,
    y: content.y,
    w: content.w - PAUSE_SIZE - 8,
    h: HUD_H,
  };
  const energy: LayoutBox = { x: hudBox.x + 12, y: hudBox.y + 22, w: Math.min(132, hudBox.w * 0.38), h: 10 };
  const textX = energy.x + energy.w + 16;
  const col = Math.max(56, (hudBox.x + hudBox.w - textX) / 2);
  return {
    content,
    buttons: [pause, ...digs],
    hud: {
      box: hudBox,
      energy,
      depth: { x: textX, y: hudBox.y + 28, align: "left" },
      score: { x: textX + col, y: hudBox.y + 28, align: "left" },
    },
  };
}

export function layoutMenuButtons(
  phase: Phase,
  viewHeight: number,
  safeView: SafeArea,
  flags?: LayoutFlags,
): UiButton[] {
  const screen = layoutScreen(phase, viewHeight, safeView, flags);
  return screen.buttons.filter((b) => !b.id.startsWith("dig-"));
}

export function layoutQualityButtons(
  viewHeight: number,
  safeView: SafeArea,
  current: QualityId,
): UiButton[] {
  return layoutScreen("settings", viewHeight, safeView, { ...defaultFlags, quality: current }).buttons.filter(
    (b) => b.id.startsWith("quality-"),
  );
}

export function layoutToggleButtons(viewHeight: number, phase: Phase, flags?: LayoutFlags): UiButton[] {
  if (phase !== "settings") return [];
  return layoutScreen("settings", viewHeight, { top: 0, right: 0, bottom: 0, left: 0 }, flags).buttons.filter((b) =>
    b.id.endsWith("-toggle"),
  );
}

export function allInteractiveButtons(
  phase: Phase,
  viewHeight: number,
  safeView: SafeArea,
  quality: QualityId,
  flags?: Partial<LayoutFlags>,
): UiButton[] {
  return layoutScreen(phase, viewHeight, safeView, { ...defaultFlags, quality, ...flags }).buttons;
}

export { VIEW_HEIGHT };
