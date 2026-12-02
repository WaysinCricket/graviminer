import {
  CELL,
  CHUNK_SIZE,
  CREDIT_LINE,
  DIG_HALF_ANGLE,
  DIG_RANGE,
  GAME_TITLE,
  STUDIO_CREDIT,
  SURFACE_Y,
  CHUNK_CELLS,
  VIEW_WIDTH,
  WORLD_CHUNKS_X,
  WORLD_WIDTH,
} from "../game/constants";
import type { GameState } from "../game/GameState";
import { QUALITY_PRESETS, type QualityId } from "../game/quality";
import type { HighScore } from "../platform/types";
import { isOreExposedAt } from "../terrain/blocking";
import { packChunkKey } from "../terrain/TerrainWorld";
import { materialPaint } from "../terrain/materials";
import {
  LABELS,
  hitButton,
  layoutScreen,
  type LayoutFlags,
  type ScreenLayout,
  type UiButton,
  type ViewLayout,
} from "../ui/layout";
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

function drawSky(ctx: CanvasRenderingContext2D, camY: number, viewHeight: number): void {
  const skyBottom = SURFACE_Y - camY;
  ctx.fillStyle = "#141218";
  ctx.fillRect(0, 0, VIEW_WIDTH, viewHeight);
  ctx.fillStyle = "#2a2420";
  const y = Math.max(0, skyBottom - 80);
  ctx.fillRect(0, y, VIEW_WIDTH, Math.max(0, skyBottom + 40 - y));
  ctx.fillStyle = "#1a100c";
  ctx.fillRect(0, skyBottom + 20, VIEW_WIDTH, viewHeight);
}

function drawButton(
  ctx: CanvasRenderingContext2D,
  b: UiButton,
  hover: boolean,
  pressed = false,
  current = false,
  primary = false,
): void {
  ctx.save();
  roundRect(ctx, b.x, b.y, b.w, b.h, 6);
  if (pressed) ctx.fillStyle = "#c9a24a";
  else if (current) ctx.fillStyle = "#3a3428";
  else if (primary) ctx.fillStyle = "#c9a24a";
  else if (hover) ctx.fillStyle = "#2e2a22";
  else ctx.fillStyle = "#221f1a";
  ctx.fill();
  ctx.strokeStyle = pressed || current || primary ? "#e0c37a" : "#6a624e";
  ctx.lineWidth = current || primary ? 1.6 : 1;
  ctx.stroke();
  ctx.fillStyle = primary || pressed ? "#16130e" : "#e6e0d4";
  const size = b.h >= 56 ? 20 : b.h >= 48 ? 17 : 15;
  ctx.font = `600 ${size}px Trebuchet MS, Segoe UI, sans-serif`;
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
  ctx.fillStyle = "#12110f";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  applyViewTransform(ctx, layout, dpr);
  ctx.imageSmoothingEnabled = preset.id === "high";
  ctx.imageSmoothingQuality = preset.id === "high" ? "high" : "low";

  drawSky(ctx, state.cameraY, viewH);

  ctx.save();
  ctx.translate(-state.cameraX, -state.cameraY);

  ctx.fillStyle = "#16110d";
  ctx.fillRect(0, SURFACE_Y - 40, WORLD_WIDTH, 20000);

  const minCx = Math.max(0, Math.floor(state.cameraX / CHUNK_SIZE) - 1);
  const maxCx = Math.min(
    Math.floor((state.cameraX + VIEW_WIDTH) / CHUNK_SIZE) + 1,
    WORLD_CHUNKS_X - 1,
  );
  const minCy = Math.floor(state.cameraY / CHUNK_SIZE) - 1;
  const maxCy = Math.floor((state.cameraY + viewH) / CHUNK_SIZE) + 1;

  const pulse = 0.5 + 0.5 * Math.sin(state.time * 3.4);
  for (let cy = minCy; cy <= maxCy; cy++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      const chunk = state.world.peekChunk(cx, cy) ?? state.world.chunks.get(packChunkKey(cx, cy));
      if (!chunk) continue;
      const canvas = getChunkCanvas(state.world, chunk);
      if (canvas) {
        ctx.imageSmoothingEnabled = preset.id === "high";
        ctx.drawImage(canvas, cx * CHUNK_SIZE, cy * CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE);
      }
      for (const pack of chunk.ores) {
        const lx = pack & 0xff;
        const ly = (pack >> 8) & 0xff;
        const cell = pack >> 16;
        const gi = chunk.cx * CHUNK_CELLS + lx;
        const gj = chunk.cy * CHUNK_CELLS + ly;
        if (!isOreExposedAt(state.world, gi, gj, true)) continue;
        const x = (gi + 0.5) * CELL;
        const y = (gj + 0.5) * CELL;
        const paint = materialPaint(cell);
        if (preset.orePulse && paint.glow) {
          ctx.save();
          ctx.globalAlpha = 0.2 + 0.18 * pulse;
          ctx.fillStyle = paint.glow;
          ctx.beginPath();
          ctx.arc(x, y, CELL * 1.15, 0, Math.PI * 2);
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

  if (state.phase === "playing" || state.phase === "paused" || state.phase === "settings") {
    if (state.phase === "playing" || state.phase === "paused") {
      drawDigSector(
        ctx,
        state.miner,
        DIG_RANGE,
        DIG_HALF_ANGLE,
        state.digActive,
        state.digBlocked,
      );
      if (state.phase === "playing" && state.hasReticle) {
        drawReticle(ctx, state.reticleX, state.reticleY, state.digBlocked);
      }
    }
  }

  state.particles.draw(ctx);
  const showMiner = state.phase !== "title" && !(state.phase === "settings" && state.settingsFrom === "title");
  if (showMiner) {
    drawMiner(ctx, state.miner, state.phase === "playing" && !state.energy.isDepleted());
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

  if (state.phase === "title") drawTitle(ctx, highScore, screen);
  if (state.phase === "paused") drawSimplePanel(ctx, screen, LABELS.paused, "地层还在。");
  if (state.phase === "settings") drawSimplePanel(ctx, screen, LABELS.settings, LABELS.quality);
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
  } else {
    for (const b of screen.buttons) {
      const qid = qualityIdFromButton(b.id);
      const current =
        (qid !== null && qid === state.quality) ||
        (b.id === "perf-toggle" && state.showPerf) ||
        (b.id === "sfx-toggle" && state.sfxOn) ||
        (b.id === "haptics-toggle" && state.hapticsOn) ||
        (b.id === "debug-toggle" && state.debugCollision);
      const primary = b.id === "play" || b.id === "again" || b.id === "resume";
      drawButton(ctx, b, hoverId === b.id, false, current, primary);
    }
  }

  if (state.phase === "playing" && state.hintTime > 0) {
    const digs = screen.buttons.filter((b) => b.id.startsWith("dig-"));
    const top = digs[0] ? digs[0].y - 52 : viewH - 140;
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.hintTime);
    ctx.fillStyle = "rgba(16, 14, 12, 0.82)";
    roundRect(ctx, 24, top, VIEW_WIDTH - 48, 40, 6);
    ctx.fill();
    ctx.strokeStyle = "#6a624e";
    ctx.stroke();
    ctx.fillStyle = "#e6e0d4";
    ctx.font = "600 13px Trebuchet MS, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(LABELS.digHint, VIEW_WIDTH / 2, top + 20);
    ctx.restore();
  }

  if (state.phase === "playing" && state.invalidHint > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.invalidHint * 2);
    ctx.fillStyle = "rgba(50, 16, 12, 0.88)";
    const y = (screen.hud?.box.y ?? 16) + 60;
    roundRect(ctx, 50, y, VIEW_WIDTH - 100, 32, 6);
    ctx.fill();
    ctx.fillStyle = "#ffd0c0";
    ctx.font = "600 13px Trebuchet MS, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state.energy.isDepleted() ? LABELS.noEnergy : LABELS.digBlocked, VIEW_WIDTH / 2, y + 16);
    ctx.restore();
  }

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
  roundRect(ctx, b.x, b.y, b.w, b.h, 6);
  ctx.fillStyle = "rgba(18, 16, 14, 0.72)";
  ctx.fill();
  ctx.strokeStyle = "#8a7a55";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#e6e0d4";
  const gx = 7;
  const gy = 10;
  ctx.fillRect(b.x + gx + 4, b.y + gy, 5, b.h - gy * 2);
  ctx.fillRect(b.x + b.w - gx - 9, b.y + gy, 5, b.h - gy * 2);
  ctx.restore();
}

function drawHoldButton(ctx: CanvasRenderingContext2D, b: UiButton, pressed: boolean): void {
  ctx.save();
  roundRect(ctx, b.x, b.y, b.w, b.h, 6);
  ctx.fillStyle = pressed ? "#c9a24a" : "rgba(20, 18, 16, 0.82)";
  ctx.fill();
  ctx.strokeStyle = pressed ? "#e0c37a" : "#8a7a55";
  ctx.lineWidth = pressed ? 2 : 1.2;
  ctx.stroke();
  ctx.fillStyle = pressed ? "#16130e" : "#e6e0d4";
  ctx.font = "600 22px Trebuchet MS, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.restore();
}

function drawHud(ctx: CanvasRenderingContext2D, state: GameState, screen: ScreenLayout): void {
  const hud = screen.hud;
  if (!hud) return;
  const energy = state.energy.energy;
  const ratio = energy / state.energy.max;
  const { box, energy: bar } = hud;

  ctx.save();
  ctx.fillStyle = "rgba(14, 12, 10, 0.72)";
  roundRect(ctx, box.x, box.y, box.w, box.h, 6);
  ctx.fill();

  ctx.fillStyle = "#b8b09f";
  ctx.font = "600 10px Trebuchet MS, Segoe UI, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(LABELS.energy, bar.x, bar.y - 3);

  roundRect(ctx, bar.x, bar.y, bar.w, bar.h, 3);
  ctx.fillStyle = "#1c1914";
  ctx.fill();
  const fillW = Math.max(0, bar.w * ratio);
  if (fillW > 0) {
    ctx.fillStyle = ratio < 0.22 ? "#c84a32" : "#7aaf5a";
    ctx.fillRect(bar.x, bar.y, fillW, bar.h);
  }
  ctx.strokeStyle = "#6a624e";
  ctx.lineWidth = 1;
  roundRect(ctx, bar.x, bar.y, bar.w, bar.h, 3);
  ctx.stroke();

  ctx.fillStyle = "#e6e0d4";
  ctx.font = "600 13px Trebuchet MS, Segoe UI, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText(`${LABELS.depth}  ${formatDepth(state.depthMeters)}`, hud.depth.x, hud.depth.y);
  ctx.fillText(`${LABELS.score}  ${state.energy.score}`, hud.score.x, hud.score.y);
  ctx.restore();
}

function drawPerfHud(ctx: CanvasRenderingContext2D, state: GameState, screen: ScreenLayout): void {
  const p = state.perf;
  const x = screen.content.x;
  const y = (screen.hud?.box.y ?? screen.content.y) + 60;
  ctx.save();
  ctx.fillStyle = "rgba(8, 8, 8, 0.82)";
  roundRect(ctx, x, y, 250, 118, 6);
  ctx.fill();
  ctx.strokeStyle = "#3a3830";
  ctx.stroke();
  ctx.fillStyle = "#b8f0c0";
  ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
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
  lines.forEach((line, i) => ctx.fillText(line, x + 8, y + 8 + i * 18));
  ctx.restore();
}

function drawTitle(ctx: CanvasRenderingContext2D, highScore: HighScore | null, screen: ScreenLayout): void {
  ctx.save();
  ctx.fillStyle = "rgba(10, 9, 8, 0.35)";
  ctx.fillRect(0, 0, VIEW_WIDTH, screen.content.y + screen.content.h + 32);
  ctx.textAlign = "center";
  if (screen.tagline) {
    ctx.font = "600 13px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillStyle = "#b8b09f";
    ctx.fillText("PHYSICS MINING", screen.tagline.x, screen.tagline.y);
  }
  if (screen.title) {
    ctx.font = "800 48px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillStyle = "#e6d3a0";
    ctx.fillText(GAME_TITLE, screen.title.x, screen.title.y);
  }
  if (screen.subtitle) {
    ctx.font = "500 14px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillStyle = "#c8c0b0";
    ctx.fillText("挖掘即移动，重力完成其余。", screen.subtitle.x, screen.subtitle.y);
  }
  if (screen.highScore && highScore && highScore.score > 0) {
    ctx.font = "600 14px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillStyle = "#e6e0d4";
    ctx.fillText(`最高纪录  ${highScore.score}  /  ${Math.floor(highScore.depth)} m`, screen.highScore.x, screen.highScore.y);
  }
  if (screen.credits) {
    ctx.font = "500 11px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillStyle = "rgba(198, 192, 176, 0.75)";
    ctx.fillText(CREDIT_LINE, screen.credits.x, screen.credits.y);
  }
  if (screen.studio) {
    ctx.font = "500 10px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillStyle = "rgba(198, 192, 176, 0.5)";
    ctx.fillText(STUDIO_CREDIT, screen.studio.x, screen.studio.y);
  }
  ctx.restore();
}

function drawSimplePanel(ctx: CanvasRenderingContext2D, screen: ScreenLayout, title: string, sub: string): void {
  ctx.save();
  ctx.fillStyle = "rgba(8, 7, 6, 0.62)";
  ctx.fillRect(0, 0, VIEW_WIDTH, screen.content.y + screen.content.h + 32);
  if (screen.title) {
    ctx.fillStyle = "#e6d3a0";
    ctx.font = "700 28px Trebuchet MS, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(title, screen.title.x, screen.title.y);
  }
  if (screen.subtitle) {
    ctx.fillStyle = "#c8c0b0";
    ctx.font = "500 14px Trebuchet MS, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(sub, screen.subtitle.x, screen.subtitle.y);
  }
  ctx.restore();
}

function drawGameOver(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  highScore: HighScore | null,
  screen: ScreenLayout,
): void {
  ctx.save();
  ctx.fillStyle = "rgba(8, 7, 6, 0.66)";
  ctx.fillRect(0, 0, VIEW_WIDTH, screen.content.y + screen.content.h + 32);
  ctx.textAlign = "center";
  if (screen.title) {
    ctx.fillStyle = "#e6d3a0";
    ctx.font = "700 28px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillText(LABELS.gameover, screen.title.x, screen.title.y);
  }
  if (screen.subtitle) {
    ctx.fillStyle = "#c8c0b0";
    ctx.font = "500 14px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillText("ENERGY GONE", screen.subtitle.x, screen.subtitle.y);
    ctx.fillStyle = "#e6e0d4";
    ctx.font = "600 16px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillText(`${LABELS.score}  ${state.energy.score}`, screen.subtitle.x, screen.subtitle.y + 48);
    ctx.fillText(`${LABELS.depth}  ${formatDepth(state.depthMeters)}`, screen.subtitle.x, screen.subtitle.y + 76);
  }
  if (screen.highScore) {
    const isBest =
      !!highScore && highScore.score === state.energy.score && state.energy.score > 0 && state.newBest;
    if (isBest) {
      ctx.fillStyle = "#e0c37a";
      ctx.font = "700 16px Trebuchet MS, Segoe UI, sans-serif";
      ctx.fillText("新纪录", screen.highScore.x, screen.highScore.y);
    } else if (highScore && highScore.score > 0) {
      ctx.fillStyle = "rgba(230, 224, 212, 0.8)";
      ctx.font = "500 14px Trebuchet MS, Segoe UI, sans-serif";
      ctx.fillText(`最高纪录  ${highScore.score}`, screen.highScore.x, screen.highScore.y);
    }
  }
  if (screen.credits) {
    ctx.fillStyle = "rgba(198, 192, 176, 0.6)";
    ctx.font = "500 11px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillText(CREDIT_LINE, screen.credits.x, screen.credits.y);
  }
  ctx.restore();
}
