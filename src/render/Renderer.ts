import {
  CELL,
  CHUNK_SIZE,
  CREDIT_LINE,
  GAME_TITLE,
  STUDIO_CREDIT,
  SURFACE_Y,
  CHUNK_CELLS,
  EXPLOSIVE_FUSE,
  VIEW_WIDTH,
  WORLD_WIDTH,
} from "../game/constants";
import { todaysBest } from "../game/daily";
import type { GameState } from "../game/GameState";
import { formatRunStats } from "../game/RunStats";
import { themeHudLabel, themeStateAt } from "../terrain/biomes";
import { wrapChunkX } from "../game/wrap";
import { QUALITY_PRESETS, type QualityId } from "../game/quality";
import type { HighScore } from "../platform/types";
import { isOreExposedAt } from "../terrain/blocking";
import { packChunkKey } from "../terrain/TerrainWorld";
import { materialPaint } from "../terrain/materials";
import {
  LABELS,
  hitButton,
  layoutScreen,
  layoutSoftlockPrompt,
  type LayoutFlags,
  type ScreenLayout,
  type UiButton,
  type ViewLayout,
} from "../ui/layout";
import { Color, Radius, Type, font, fontMono } from "../ui/tokens";
import { setPixelsPerCell } from "./context";
import { drawDigSector, drawMiner, drawReticle } from "./minerSprite";
import { getChunkCanvas, getGemSprite } from "./textures";

export type { ViewLayout, UiButton };
export { hitButton };
export {
  computeLayout,
  cssToView,
  viewToWorld,
  layoutMenuButtons as layoutButtons,
} from "../ui/layout";

function flagsOf(state: GameState): LayoutFlags {
  return {
    quality: state.quality,
    sfxOn: state.sfxOn,
    hapticsOn: state.hapticsOn,
    showPerf: state.showPerf,
    debugCollision: state.debugCollision,
  };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fillRound(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
): void {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSky(ctx: CanvasRenderingContext2D, camY: number, viewHeight: number): void {
  const skyBottom = SURFACE_Y - camY;
  ctx.fillStyle = Color.skyTop;
  ctx.fillRect(0, 0, VIEW_WIDTH, viewHeight);
  const y = Math.max(0, skyBottom - 90);
  ctx.fillStyle = Color.skyHorizon;
  ctx.fillRect(0, y, VIEW_WIDTH, Math.max(0, skyBottom + 24 - y));
  ctx.fillStyle = Color.cave;
  ctx.fillRect(0, skyBottom + 16, VIEW_WIDTH, viewHeight);
}

type ButtonKind = "primary" | "secondary" | "ghost" | "selected" | "plain";

function drawButton(
  ctx: CanvasRenderingContext2D,
  b: UiButton,
  hover: boolean,
  pressed = false,
  current = false,
  primary = false,
): void {
  const kind: ButtonKind = primary ? "primary" : current ? "selected" : "secondary";
  drawStyledButton(ctx, b, kind, hover, pressed);
}

function drawStyledButton(
  ctx: CanvasRenderingContext2D,
  b: UiButton,
  kind: ButtonKind,
  hover: boolean,
  pressed = false,
): void {
  ctx.save();
  let fill: string;
  let ink: string;
  if (kind === "primary") {
    fill = pressed ? Color.primaryPressed : Color.primary;
    ink = Color.primaryInk;
  } else if (kind === "selected") {
    fill = Color.selected;
    ink = Color.selectedInk;
  } else if (kind === "ghost") {
    fill = hover || pressed ? "rgba(247, 244, 239, 0.16)" : "rgba(247, 244, 239, 0.08)";
    ink = Color.paper;
  } else {
    fill = pressed || hover ? Color.secondaryPressed : Color.secondary;
    ink = Color.secondaryInk;
  }
  fillRound(ctx, b.x, b.y, b.w, b.h, Radius.lg, fill);
  ctx.fillStyle = ink;
  const size = b.h >= 56 ? Type.buttonLg : b.h >= 48 ? Type.button : Type.caption;
  ctx.font = font(size, 600);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.restore();
}

function formatDepth(meters: number): string {
  if (meters < 10) return `${meters.toFixed(1)} m`;
  return `${Math.floor(meters)} m`;
}

function qualityIdFromButton(id: string): QualityId | null {
  if (id === "quality-low") return "low";
  if (id === "quality-med") return "med";
  if (id === "quality-high") return "high";
  return null;
}

function applyViewTransform(
  ctx: CanvasRenderingContext2D,
  layout: ViewLayout,
  dpr: number,
): void {
  const { scale, ox, oy } = layout;
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
  ctx.beginPath();
  ctx.rect(0, 0, VIEW_WIDTH, layout.viewHeight);
  ctx.clip();
}

function forVisibleWorldX(
  x: number,
  cameraX: number,
  viewW: number,
  pad: number,
  fn: (drawX: number) => void,
): void {
  for (const k of [-1, 0, 1] as const) {
    const dx = x + k * WORLD_WIDTH;
    if (dx + pad >= cameraX && dx - pad <= cameraX + viewW) fn(dx);
  }
}

/** World pass: terrain, miner, particles. Uses peekChunk only — never generates. */
export function renderWorld(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  layout: ViewLayout,
  dpr: number,
): void {
  const preset = QUALITY_PRESETS[state.quality];
  setPixelsPerCell(preset.pixelsPerCell);
  state.particles.cap = preset.particles;

  const viewH = layout.viewHeight;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = Color.letterbox;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  applyViewTransform(ctx, layout, dpr);
  ctx.imageSmoothingEnabled = preset.id === "high";
  ctx.imageSmoothingQuality = preset.id === "high" ? "high" : "low";

  drawSky(ctx, state.cameraY, viewH);

  ctx.save();
  ctx.translate(-state.cameraX, -state.cameraY);

  ctx.fillStyle = Color.cave;
  const caveLeft = Math.floor(state.cameraX / WORLD_WIDTH) * WORLD_WIDTH - WORLD_WIDTH;
  for (let ox = caveLeft; ox < state.cameraX + VIEW_WIDTH + WORLD_WIDTH; ox += WORLD_WIDTH) {
    ctx.fillRect(ox, SURFACE_Y - 40, WORLD_WIDTH, 20000);
  }

  const minCx = Math.floor(state.cameraX / CHUNK_SIZE) - 1;
  const maxCx = Math.floor((state.cameraX + VIEW_WIDTH) / CHUNK_SIZE) + 1;
  const minCy = Math.floor(state.cameraY / CHUNK_SIZE) - 1;
  const maxCy = Math.floor((state.cameraY + viewH) / CHUNK_SIZE) + 1;

  const pulse = 0.5 + 0.5 * Math.sin(state.time * 3.4);
  for (let cy = minCy; cy <= maxCy; cy++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      const stored = wrapChunkX(cx);
      const chunk = state.world.peekChunk(stored, cy) ?? state.world.chunks.get(packChunkKey(stored, cy));
      if (!chunk) continue;
      const originX = cx * CHUNK_SIZE;
      const canvas = getChunkCanvas(state.world, chunk);
      if (canvas) {
        ctx.imageSmoothingEnabled = preset.id === "high";
        ctx.drawImage(canvas, originX, cy * CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE);
      }
      for (const pack of chunk.ores) {
        const lx = pack & 0xff;
        const ly = (pack >> 8) & 0xff;
        const cell = pack >> 16;
        const gi = chunk.cx * CHUNK_CELLS + lx;
        const gj = chunk.cy * CHUNK_CELLS + ly;
        if (!isOreExposedAt(state.world, gi, gj, true)) continue;
        const x = originX + (lx + 0.5) * CELL;
        const y = (gj + 0.5) * CELL;
        const paint = materialPaint(cell);
        if (preset.orePulse && paint.glow) {
          ctx.save();
          ctx.globalAlpha = 0.14 + 0.12 * pulse;
          ctx.fillStyle = paint.glow;
          ctx.beginPath();
          ctx.arc(x, y, CELL * 1.05, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        const gem = getGemSprite(cell);
        if (gem) {
          const s = CELL * 1.85;
          ctx.drawImage(gem, x - s / 2, y - s / 2, s, s);
        } else {
          ctx.fillStyle = paint.fill;
          ctx.beginPath();
          ctx.moveTo(x, y - 3);
          ctx.lineTo(x + 3, y);
          ctx.lineTo(x, y + 3);
          ctx.lineTo(x - 3, y);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
  }

  const viewW = VIEW_WIDTH;
  if (state.phase === "playing" || state.phase === "paused" || state.phase === "settings") {
    if (state.phase === "playing" || state.phase === "paused") {
      forVisibleWorldX(0, state.cameraX, viewW, WORLD_WIDTH, (ox) => {
        ctx.save();
        ctx.translate(ox, 0);
        drawDigSector(ctx, state.miner, {
          active: state.digActive,
          blocked: state.digBlocked,
          heldLeft: state.heldLeft,
          heldForward: state.heldForward,
          heldRight: state.heldRight,
        });
        if (state.phase === "playing" && state.hasReticle) {
          drawReticle(ctx, state.reticleX, state.reticleY, state.digBlocked);
        }
        ctx.restore();
      });
    }
  }

  forVisibleWorldX(0, state.cameraX, viewW, WORLD_WIDTH, (ox) => {
    ctx.save();
    ctx.translate(ox, 0);
    state.particles.draw(ctx);
    ctx.restore();
  });
  const showMiner =
    state.phase !== "settings" || state.settingsFrom !== "title";
  if (showMiner) {
    const lampOn = state.phase === "title" || (state.phase === "playing" && !state.energy.isDepleted());
    forVisibleWorldX(state.miner.x, state.cameraX, viewW, 80, (dx) => {
      const shift = dx - state.miner.x;
      ctx.save();
      ctx.translate(shift, 0);
      if (state.phase === "playing" && state.resonance.layer > 0) {
        drawResonanceGlow(ctx, state.miner.x, state.miner.y, state.resonance.layer);
      }
      drawMiner(ctx, state.miner, lampOn);
      if (state.phase === "playing" && state.resonance.layer > 0) {
        drawResonanceBadge(ctx, state.miner.x, state.miner.y - state.miner.radius - 10, state.resonance.layer);
      }
      ctx.restore();
    });
  }
  if (state.phase === "playing" || state.phase === "paused" || state.phase === "gameover") {
    for (const rock of state.rocks) {
      forVisibleWorldX(rock.body.x, state.cameraX, viewW, 40, (dx) => {
        ctx.save();
        ctx.translate(dx - rock.body.x, 0);
        drawLooseRock(ctx, rock);
        ctx.restore();
      });
    }
    for (const shard of state.shards ?? []) {
      forVisibleWorldX(shard.body.x, state.cameraX, viewW, 24, (dx) => {
        ctx.save();
        ctx.translate(dx - shard.body.x, 0);
        drawLooseRock(ctx, shard);
        ctx.restore();
      });
    }
    for (const charge of state.charges) {
      if (!charge.alive) continue;
      forVisibleWorldX(charge.body.x, state.cameraX, viewW, 40, (dx) => {
        ctx.save();
        ctx.translate(dx - charge.body.x, 0);
        drawCharge(ctx, charge);
        ctx.restore();
      });
    }
  }
  if (state.phase === "gameover" && state.replay.playing) {
    const pose = state.replay.poseAt();
    if (pose) {
      forVisibleWorldX(pose.x, state.cameraX, viewW, 40, (dx) => {
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.translate(dx, pose.y);
        ctx.rotate(-pose.angle);
        ctx.fillStyle = Color.paper;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    }
  }

  if (state.debugCollision && state.phase !== "title") {
    drawCollisionDebug(ctx, state);
  }

  ctx.restore();
}

function drawCollisionDebug(ctx: CanvasRenderingContext2D, state: GameState): void {
  ctx.save();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "rgba(80, 220, 255, 0.9)";
  for (const s of state.lastContour) {
    ctx.beginPath();
    ctx.moveTo(s.ax, s.ay);
    ctx.lineTo(s.bx, s.by);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255, 80, 80, 0.95)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(state.miner.x, state.miner.y, state.miner.radius, 0, Math.PI * 2);
  ctx.stroke();
  for (const c of state.lastContacts) {
    ctx.fillStyle = "rgba(255, 220, 60, 0.95)";
    ctx.beginPath();
    ctx.arc(c.px, c.py, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(120, 255, 90, 0.95)";
    ctx.beginPath();
    ctx.moveTo(c.px, c.py);
    ctx.lineTo(c.px + c.nx * 14, c.py + c.ny * 14);
    ctx.stroke();
  }
  ctx.restore();
}

/** UI pass: HUD, menus, dig buttons. Drawn at a sharper DPR than the world. */
export function renderUi(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  layout: ViewLayout,
  hoverId: string | null,
  highScore: HighScore | null,
  dpr: number,
  opts: { clear?: boolean } = {},
): void {
  const viewH = layout.viewHeight;
  if (opts.clear !== false) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
  ctx.save();
  applyViewTransform(ctx, layout, dpr);

  const screen = layoutScreen(state.phase, viewH, state.safeView, flagsOf(state));

  if (state.phase === "playing") drawHud(ctx, state, screen);

  if (state.phase === "title") drawTitle(ctx, state, highScore, screen);
  if (state.phase === "paused") drawPaused(ctx, screen);
  if (state.phase === "settings") drawSettingsPanel(ctx, screen);
  if (state.phase === "gameover") drawGameOver(ctx, state, highScore, screen);

  if (state.phase === "playing") {
    for (const b of screen.buttons) {
      if (b.id === "pause") {
        drawPauseGlyph(ctx, b);
      } else {
        const pressed =
          (b.id === "dig-left" && state.heldLeft) ||
          (b.id === "dig-forward" && state.heldForward) ||
          (b.id === "dig-right" && state.heldRight);
        drawHoldButton(ctx, b, pressed);
      }
    }
  } else if (state.phase === "settings") {
    drawSettingsButtons(ctx, state, screen, hoverId);
  } else {
    for (const b of screen.buttons) {
      const primary = b.id === "play" || b.id === "again" || b.id === "resume";
      const ghost = b.id === "settings" && state.phase === "title";
      if (ghost) drawStyledButton(ctx, b, "ghost", hoverId === b.id);
      else drawButton(ctx, b, hoverId === b.id, false, false, primary);
    }
  }

  if (state.phase === "playing" && state.hintTime > 0) {
    const digs = screen.buttons.filter((b) => b.id.startsWith("dig-"));
    const top = digs[0] ? digs[0].y - 56 : viewH - 140;
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.hintTime);
    fillRound(ctx, 28, top, VIEW_WIDTH - 56, 40, Radius.pill, Color.hint);
    ctx.fillStyle = Color.hintInk;
    ctx.font = font(Type.caption, 600);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(LABELS.digHint, VIEW_WIDTH / 2, top + 20);
    ctx.restore();
  }

  if (state.phase === "playing" && state.invalidHint > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.invalidHint * 2);
    const y = (screen.hud?.box.y ?? 16) + 68;
    fillRound(ctx, 56, y, VIEW_WIDTH - 112, 32, Radius.pill, Color.warn);
    ctx.fillStyle = Color.warnInk;
    ctx.font = font(Type.caption, 600);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state.energy.isDepleted() ? LABELS.noEnergy : LABELS.digBlocked, VIEW_WIDTH / 2, y + 16);
    ctx.restore();
  }

  if (state.phase === "playing") drawSoftlockOverlay(ctx, state, screen, hoverId);

  if (state.showPerf) drawPerfHud(ctx, state, screen);
  ctx.restore();
}

/**
 * Composite helper for callers that only have one context (tests, simple previews).
 * The live page should render the world at world DPR and the UI at UI DPR.
 */
export function renderGame(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  layout: ViewLayout,
  hoverId: string | null,
  highScore: HighScore | null,
): void {
  const dpr = state.uiPixelRatio || state.pixelRatio || 1;
  renderWorld(ctx, state, layout, state.pixelRatio || dpr);
  renderUi(ctx, state, layout, hoverId, highScore, dpr, { clear: false });
}

function drawPauseGlyph(ctx: CanvasRenderingContext2D, b: UiButton): void {
  ctx.save();
  fillRound(ctx, b.x, b.y, b.w, b.h, Radius.md, Color.hud);
  ctx.fillStyle = Color.hudInk;
  const gx = 8;
  const gy = 12;
  const bw = 5;
  ctx.beginPath();
  roundRect(ctx, b.x + gx + 3, b.y + gy, bw, b.h - gy * 2, 2);
  ctx.fill();
  roundRect(ctx, b.x + b.w - gx - 8, b.y + gy, bw, b.h - gy * 2, 2);
  ctx.fill();
  ctx.restore();
}

function drawHoldButton(ctx: CanvasRenderingContext2D, b: UiButton, pressed: boolean): void {
  ctx.save();
  fillRound(ctx, b.x, b.y, b.w, b.h, Radius.lg, pressed ? Color.primary : Color.hud);
  const ink = pressed ? Color.primaryInk : Color.hudInk;
  const cx = b.x + b.w / 2;
  const iconY = b.y + b.h * 0.38;
  const dir = b.id === "dig-left" ? -1 : b.id === "dig-right" ? 1 : 0;
  drawDigIcon(ctx, cx, iconY, dir, ink);
  ctx.fillStyle = ink;
  ctx.font = font(Type.caption, 600);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, cx, b.y + b.h * 0.76);
  ctx.restore();
}

function drawDigIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  dir: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (dir === -1) ctx.rotate(Math.PI / 2);
  else if (dir === 1) ctx.rotate(-Math.PI / 2);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-11, -5);
  ctx.lineTo(0, 9);
  ctx.lineTo(11, -5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -11, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHud(ctx: CanvasRenderingContext2D, state: GameState, screen: ScreenLayout): void {
  const hud = screen.hud;
  if (!hud) return;
  const energy = state.energy.energy;
  const ratio = energy / state.energy.max;
  const { box, energy: bar } = hud;

  ctx.save();
  fillRound(ctx, box.x, box.y, box.w, box.h, Radius.md, Color.hud);

  ctx.fillStyle = Color.inkMuted;
  ctx.font = font(Type.hudLabel, 600);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(LABELS.energy, bar.x, bar.y - 5);

  fillRound(ctx, bar.x, bar.y, bar.w, bar.h, Radius.pill, Color.energyTrack);
  const fillW = Math.max(0, bar.w * ratio);
  if (fillW > 1) {
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, bar.x, bar.y, bar.w, bar.h, Radius.pill);
    ctx.clip();
    ctx.fillStyle = ratio < 0.22 ? Color.energyLow : Color.energy;
    ctx.fillRect(bar.x, bar.y, fillW, bar.h);
    ctx.restore();
  }

  const drawStat = (slot: { x: number; y: number }, label: string, value: string) => {
    ctx.textAlign = "left";
    ctx.fillStyle = Color.inkMuted;
    ctx.font = font(Type.hudLabel, 600);
    ctx.textBaseline = "alphabetic";
    ctx.fillText(label, slot.x, slot.y - 10);
    ctx.fillStyle = Color.hudInk;
    ctx.font = font(Type.hud, 600);
    ctx.textBaseline = "middle";
    ctx.fillText(value, slot.x, slot.y + 2);
  };
  const biome = themeHudLabel(themeStateAt(state.depthMeters, state.seed));
  const depthLabel = biome ? `${LABELS.depth} · ${biome}` : LABELS.depth;
  drawStat(hud.depth, depthLabel, formatDepth(state.depthMeters));
  drawStat(hud.score, LABELS.score, String(state.energy.score));
  if (state.resonance.layer > 0) {
    ctx.fillStyle = Color.primary;
    ctx.font = font(Type.hud, 700);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(`${state.resonance.layer}×`, box.x + box.w - 8, box.y + box.h / 2);
  }
  ctx.restore();
}

function drawPerfHud(ctx: CanvasRenderingContext2D, state: GameState, screen: ScreenLayout): void {
  const p = state.perf;
  const x = screen.content.x;
  const y = (screen.hud?.box.y ?? screen.content.y) + 68;
  ctx.save();
  const statsLine = state.runStats ? formatRunStats(state.runStats) : "";
  const extra = statsLine ? 1 : 0;
  fillRound(ctx, x, y, 250, 118 + extra * 18, Radius.md, Color.hint);
  ctx.fillStyle = "#B8F0C0";
  ctx.font = fontMono(11, 600);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const lines = [
    `FPS ${p.fps.toFixed(1)}   present ${p.frameMs.toFixed(2)} ms`,
    `cpu ${p.cpuMs.toFixed(2)} ms   phys ${p.physicsMs.toFixed(2)} ms`,
    `rend ${p.renderMs.toFixed(2)} ms   map ${p.mapGenMs.toFixed(2)} ms`,
    `chunks ${p.chunkCount}   contours ${p.contourRebuilds}`,
    `world dpr ${state.pixelRatio.toFixed(2)}   ui dpr ${state.uiPixelRatio.toFixed(2)}`,
    `quality ${QUALITY_PRESETS[state.quality].label}`,
  ];
  if (statsLine) lines.push(`run ${statsLine}`);
  lines.forEach((line, i) => ctx.fillText(line, x + 10, y + 8 + i * 18));
  ctx.restore();
}

function drawTitle(ctx: CanvasRenderingContext2D, state: GameState, highScore: HighScore | null, screen: ScreenLayout): void {
  ctx.save();
  ctx.fillStyle = "rgba(28, 26, 24, 0.28)";
  ctx.fillRect(0, 0, VIEW_WIDTH, screen.content.y + screen.content.h + 32);
  ctx.textAlign = "center";
  if (screen.tagline) {
    ctx.font = font(Type.caption, 600);
    ctx.fillStyle = "rgba(247, 244, 239, 0.7)";
    ctx.fillText("PHYSICS MINING", screen.tagline.x, screen.tagline.y);
  }
  if (screen.title) {
    ctx.font = font(Type.display, 700);
    ctx.fillStyle = Color.paper;
    ctx.fillText(GAME_TITLE, screen.title.x, screen.title.y);
  }
  if (screen.subtitle) {
    ctx.font = font(Type.body, 500);
    ctx.fillStyle = "rgba(247, 244, 239, 0.8)";
    ctx.fillText("挖掘即移动，重力完成其余。", screen.subtitle.x, screen.subtitle.y);
  }
  if (screen.highScore) {
    const today = todaysBest(state.dailyBoard, state.dailyDate);
    ctx.font = font(Type.caption, 600);
    ctx.fillStyle = "rgba(247, 244, 239, 0.75)";
    if (today && today.score > 0) {
      ctx.fillText(`今日最佳  ${today.score}  /  ${Math.floor(today.depth)} m`, screen.highScore.x, screen.highScore.y);
    } else if (highScore && highScore.score > 0) {
      ctx.fillText(`最高纪录  ${highScore.score}  /  ${Math.floor(highScore.depth)} m`, screen.highScore.x, screen.highScore.y);
    }
  }
  if (screen.credits) {
    ctx.font = font(Type.micro, 500);
    ctx.fillStyle = "rgba(247, 244, 239, 0.55)";
    ctx.fillText(CREDIT_LINE, screen.credits.x, screen.credits.y);
  }
  if (screen.studio) {
    ctx.font = font(Type.micro, 500);
    ctx.fillStyle = "rgba(247, 244, 239, 0.4)";
    ctx.fillText(STUDIO_CREDIT, screen.studio.x, screen.studio.y);
  }
  ctx.restore();
}

function drawPaused(ctx: CanvasRenderingContext2D, screen: ScreenLayout): void {
  ctx.save();
  ctx.fillStyle = Color.overlay;
  ctx.fillRect(0, 0, VIEW_WIDTH, screen.content.y + screen.content.h + 32);
  if (screen.title) {
    ctx.fillStyle = Color.paper;
    ctx.font = font(Type.title, 700);
    ctx.textAlign = "center";
    ctx.fillText(LABELS.paused, screen.title.x, screen.title.y);
  }
  if (screen.subtitle) {
    ctx.fillStyle = "rgba(247, 244, 239, 0.75)";
    ctx.font = font(Type.body, 500);
    ctx.textAlign = "center";
    ctx.fillText("地层还在。", screen.subtitle.x, screen.subtitle.y);
  }
  ctx.restore();
}

function drawSettingsPanel(ctx: CanvasRenderingContext2D, screen: ScreenLayout): void {
  ctx.save();
  ctx.fillStyle = Color.overlayHeavy;
  ctx.fillRect(0, 0, VIEW_WIDTH, screen.content.y + screen.content.h + 32);
  if (screen.title) {
    ctx.fillStyle = Color.paper;
    ctx.font = font(Type.title, 700);
    ctx.textAlign = "center";
    ctx.fillText(LABELS.settings, screen.title.x, screen.title.y);
  }
  if (screen.subtitle) {
    ctx.fillStyle = "rgba(247, 244, 239, 0.7)";
    ctx.font = font(Type.caption, 600);
    ctx.textAlign = "center";
    ctx.fillText(LABELS.quality, screen.subtitle.x, screen.subtitle.y);
  }
  ctx.restore();
}

function drawSettingsButtons(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  screen: ScreenLayout,
  hoverId: string | null,
): void {
  const quality = screen.buttons.filter((b) => b.id.startsWith("quality-"));
  if (quality.length > 0) {
    const first = quality[0]!;
    const last = quality[quality.length - 1]!;
    const pad = 3;
    fillRound(
      ctx,
      first.x - pad,
      first.y - pad,
      last.x + last.w - first.x + pad * 2,
      first.h + pad * 2,
      Radius.lg,
      "rgba(247, 244, 239, 0.14)",
    );
    for (const b of quality) {
      const current = qualityIdFromButton(b.id) === state.quality;
      if (current) {
        fillRound(ctx, b.x, b.y, b.w, b.h, Radius.md, Color.paper);
        ctx.fillStyle = Color.ink;
      } else {
        ctx.fillStyle = "rgba(247, 244, 239, 0.8)";
      }
      ctx.font = font(Type.caption, 600);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    }
  }

  for (const b of screen.buttons) {
    if (b.id.startsWith("quality-")) continue;
    if (b.id.endsWith("-toggle")) {
      const on =
        (b.id === "sfx-toggle" && state.sfxOn) ||
        (b.id === "haptics-toggle" && state.hapticsOn) ||
        (b.id === "perf-toggle" && state.showPerf) ||
        (b.id === "debug-toggle" && state.debugCollision);
      drawToggleRow(ctx, b, on, hoverId === b.id);
    } else {
      drawStyledButton(ctx, b, "secondary", hoverId === b.id);
    }
  }
}

function drawToggleRow(ctx: CanvasRenderingContext2D, b: UiButton, on: boolean, hover: boolean): void {
  ctx.save();
  fillRound(ctx, b.x, b.y, b.w, b.h, Radius.md, hover ? Color.secondaryPressed : Color.secondary);
  ctx.fillStyle = Color.ink;
  ctx.font = font(Type.button, 600);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + 18, b.y + b.h / 2 + 1);

  const tw = 48;
  const th = 26;
  const tx = b.x + b.w - 18 - tw;
  const ty = b.y + (b.h - th) / 2;
  fillRound(ctx, tx, ty, tw, th, Radius.pill, on ? Color.primary : "rgba(44, 42, 40, 0.18)");
  const knob = 20;
  const kx = on ? tx + tw - 4 - knob : tx + 4;
  fillRound(ctx, kx, ty + 3, knob, knob, Radius.pill, Color.paper);
  ctx.restore();
}

function drawGameOver(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  highScore: HighScore | null,
  screen: ScreenLayout,
): void {
  ctx.save();
  ctx.fillStyle = Color.overlayHeavy;
  ctx.fillRect(0, 0, VIEW_WIDTH, screen.content.y + screen.content.h + 32);
  ctx.textAlign = "center";
  if (screen.title) {
    ctx.fillStyle = Color.paper;
    ctx.font = font(Type.title, 700);
    ctx.fillText(gameOverTitle(state), screen.title.x, screen.title.y);
  }
  if (screen.subtitle) {
    ctx.fillStyle = "rgba(247, 244, 239, 0.7)";
    ctx.font = font(Type.body, 500);
    ctx.fillText(gameOverSubtitle(state), screen.subtitle.x, screen.subtitle.y);
  }

  const drawBigStat = (slot: { x: number; y: number } | undefined, label: string, value: string) => {
    if (!slot) return;
    ctx.fillStyle = "rgba(247, 244, 239, 0.6)";
    ctx.font = font(Type.statLabel, 600);
    ctx.fillText(label, slot.x, slot.y - 22);
    ctx.fillStyle = Color.paper;
    ctx.font = font(Type.stat, 700);
    ctx.fillText(value, slot.x, slot.y);
  };
  drawBigStat(screen.score, LABELS.score, String(state.energy.score));
  drawBigStat(screen.depth, LABELS.depth, formatDepth(state.depthMeters));
  drawBigStat(screen.resonance, LABELS.resonance, String(state.resonance.peakLayer));
  drawBigStat(screen.blast, LABELS.blast, String(Math.max(state.biggestBlast, state.biggestCollapse)));

  if (screen.replay) drawReplayCard(ctx, state, screen.replay);

  if (screen.highScore) {
    const isBest =
      !!highScore && highScore.score === state.energy.score && state.energy.score > 0 && state.newBest;
    if (isBest) {
      ctx.fillStyle = Color.minerHelm;
      ctx.font = font(Type.body, 700);
      ctx.fillText("新纪录", screen.highScore.x, screen.highScore.y);
    } else if (highScore && highScore.score > 0) {
      ctx.fillStyle = "rgba(247, 244, 239, 0.65)";
      ctx.font = font(Type.caption, 500);
      ctx.fillText(`最高纪录  ${highScore.score}`, screen.highScore.x, screen.highScore.y);
    }
  }
  if (screen.daily && state.dailyRun) {
    const today = todaysBest(state.dailyBoard, state.dailyDate);
    ctx.fillStyle = "rgba(247, 244, 239, 0.65)";
    ctx.font = font(Type.caption, 500);
    const line = today ? `${LABELS.dailyBest}  ${today.score}` : LABELS.daily;
    ctx.fillText(line, screen.daily.x, screen.daily.y);
  }
  if (screen.credits) {
    ctx.fillStyle = "rgba(247, 244, 239, 0.4)";
    ctx.font = font(Type.micro, 500);
    ctx.fillText(CREDIT_LINE, screen.credits.x, screen.credits.y);
  }
  ctx.restore();
}

function gameOverTitle(state: GameState): string {
  if (state.endReason === "TRAPPED") return LABELS.gameoverTrapped;
  if (state.endReason === "ABANDONED") return LABELS.gameoverAbandoned;
  return LABELS.gameover;
}

function gameOverSubtitle(state: GameState): string {
  if (state.endReason === "TRAPPED") return LABELS.gameoverTrappedSub;
  if (state.endReason === "ABANDONED") return LABELS.gameoverAbandonedSub;
  return LABELS.gameoverEnergySub;
}

function drawSoftlockOverlay(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  screen: ScreenLayout,
  hoverId: string | null,
): void {
  const countdown = state.softlock.trapCountdown;
  if (countdown > 0) {
    const y = (screen.hud?.box.y ?? 16) + 68;
    ctx.save();
    fillRound(ctx, 56, y, VIEW_WIDTH - 112, 36, Radius.pill, Color.warn);
    ctx.fillStyle = Color.warnInk;
    ctx.font = font(Type.caption, 700);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${LABELS.trappedHint}  ${Math.ceil(countdown)}`, VIEW_WIDTH / 2, y + 18);
    ctx.restore();
  }

  if (!state.softlock.promptVisible) return;
  const buttons = layoutSoftlockPrompt(state.viewHeight, state.safeView);
  const top = buttons.reduce((m, b) => Math.min(m, b.y), state.viewHeight) - 52;
  ctx.save();
  fillRound(ctx, 32, top, VIEW_WIDTH - 64, 44, Radius.pill, Color.hint);
  ctx.fillStyle = Color.hintInk;
  ctx.font = font(Type.caption, 600);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(LABELS.stuckHint, VIEW_WIDTH / 2, top + 22);
  ctx.restore();
  for (const b of buttons) {
    const primary = b.id === "abandon";
    drawButton(ctx, b, hoverId === b.id, false, false, primary);
  }
}

function drawResonanceGlow(ctx: CanvasRenderingContext2D, x: number, y: number, layer: number): void {
  ctx.save();
  const r = 18 + layer * 3;
  const g = ctx.createRadialGradient(x, y, 6, x, y, r);
  g.addColorStop(0, "rgba(196, 92, 62, 0.28)");
  g.addColorStop(1, "rgba(196, 92, 62, 0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawResonanceBadge(ctx: CanvasRenderingContext2D, x: number, y: number, layer: number): void {
  ctx.save();
  ctx.font = font(Type.caption, 700);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = Color.primary;
  ctx.fillText(String(layer), x, y);
  ctx.restore();
}

function drawLooseRock(ctx: CanvasRenderingContext2D, rock: { body: { x: number; y: number; angle: number; radius: number }; cell: number }): void {
  const paint = materialPaint(rock.cell);
  ctx.save();
  ctx.translate(rock.body.x, rock.body.y);
  ctx.rotate(-rock.body.angle);
  ctx.fillStyle = paint.fill;
  ctx.beginPath();
  ctx.arc(0, 0, rock.body.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(40, 42, 46, 0.35)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-rock.body.radius * 0.4, -rock.body.radius * 0.2);
  ctx.lineTo(rock.body.radius * 0.2, rock.body.radius * 0.45);
  ctx.stroke();
  ctx.restore();
}

function drawCharge(ctx: CanvasRenderingContext2D, charge: { body: { x: number; y: number; radius: number }; fuse: number; pending: number }): void {
  const { body } = charge;
  const t = charge.pending > 0 ? 0.15 : Math.max(0, charge.fuse) / EXPLOSIVE_FUSE;
  const blink = charge.pending > 0 || Math.floor(charge.fuse * 8) % 2 === 0;
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.fillStyle = blink ? Color.primary : "#8E3A28";
  ctx.beginPath();
  ctx.arc(0, 0, body.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = Color.paper;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, body.radius + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t);
  ctx.stroke();
  ctx.restore();
}

function drawReplayCard(ctx: CanvasRenderingContext2D, state: GameState, box: { x: number; y: number; w: number; h: number }): void {
  const clip = state.replay.clip;
  fillRound(ctx, box.x, box.y, box.w, box.h, Radius.md, "rgba(247, 244, 239, 0.12)");
  ctx.fillStyle = "rgba(247, 244, 239, 0.6)";
  ctx.font = font(Type.statLabel, 600);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(LABELS.replay, box.x + 12, box.y + 16);
  if (!clip || clip.samples.length < 2) {
    ctx.fillStyle = "rgba(247, 244, 239, 0.45)";
    ctx.font = font(Type.caption, 500);
    ctx.fillText("—", box.x + 12, box.y + box.h / 2 + 8);
    return;
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of clip.samples) {
    if (s.x < minX) minX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.x > maxX) maxX = s.x;
    if (s.y > maxY) maxY = s.y;
  }
  const pad = 16;
  const innerW = box.w - pad * 2;
  const innerH = box.h - 28;
  const spanX = Math.max(40, maxX - minX);
  const spanY = Math.max(40, maxY - minY);
  const scale = Math.min(innerW / spanX, innerH / spanY);
  const ox = box.x + pad + (innerW - spanX * scale) / 2;
  const oy = box.y + 22 + (innerH - spanY * scale) / 2;
  const mapX = (x: number) => ox + (x - minX) * scale;
  const mapY = (y: number) => oy + (y - minY) * scale;
  ctx.strokeStyle = "rgba(247, 244, 239, 0.7)";
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  clip.samples.forEach((s, i) => {
    if (i === 0) ctx.moveTo(mapX(s.x), mapY(s.y));
    else ctx.lineTo(mapX(s.x), mapY(s.y));
  });
  ctx.stroke();
  const pose = state.replay.poseAt() ?? clip.samples[clip.samples.length - 1]!;
  ctx.fillStyle = Color.primary;
  ctx.beginPath();
  ctx.arc(mapX(pose.x), mapY(pose.y), 4, 0, Math.PI * 2);
  ctx.fill();
}
