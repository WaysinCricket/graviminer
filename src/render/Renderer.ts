import {
  CELL,
  CHUNK_CELLS,
  CHUNK_SIZE,
  CREDIT_LINE,
  DIG_HALF_ANGLE,
  DIG_RANGE,
  GAME_TITLE,
  STUDIO_CREDIT,
  SURFACE_Y,
  VIEW_WIDTH,
  WORLD_CHUNKS_X,
  WORLD_WIDTH,
} from "../game/constants";
import type { GameState } from "../game/GameState";
import { QUALITY_PRESETS, type QualityId } from "../game/quality";
import type { HighScore } from "../platform/types";
import { packChunkKey } from "../terrain/TerrainWorld";
import { materialPaint } from "../terrain/materials";
import {
  hitButton,
  layoutDigButtons,
  layoutMenuButtons,
  layoutQualityButtons,
  layoutToggleButtons,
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
  const grad = ctx.createLinearGradient(0, -camY, 0, skyBottom + 80);
  grad.addColorStop(0, "#151028");
  grad.addColorStop(0.45, "#3a2a4a");
  grad.addColorStop(0.8, "#c9844a");
  grad.addColorStop(1, "#e8c07a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_WIDTH, viewHeight);

  ctx.fillStyle = "#2a1810";
  ctx.beginPath();
  ctx.moveTo(0, skyBottom + 40);
  for (let x = 0; x <= VIEW_WIDTH; x += 16) {
    const h = Math.sin(x * 0.02) * 18 + Math.sin(x * 0.05 + 1) * 8;
    ctx.lineTo(x, skyBottom - 20 + h);
  }
  ctx.lineTo(VIEW_WIDTH, viewHeight);
  ctx.lineTo(0, viewHeight);
  ctx.fill();
}

function drawButton(
  ctx: CanvasRenderingContext2D,
  b: UiButton,
  hover: boolean,
  pressed = false,
  current = false,
): void {
  ctx.save();
  roundRect(ctx, b.x, b.y, b.w, b.h, 14);
  if (pressed) ctx.fillStyle = "#fff0a8";
  else if (current || hover) ctx.fillStyle = "#f0c45a";
  else ctx.fillStyle = "#e2b34a";
  ctx.fill();
  ctx.strokeStyle = pressed ? "#fff" : "#6a4a12";
  ctx.lineWidth = pressed ? 3 : 2;
  ctx.stroke();
  ctx.fillStyle = "#2a1a08";
  ctx.font = "700 20px Trebuchet MS, Segoe UI, sans-serif";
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

export function renderGame(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  layout: ViewLayout,
  hoverId: string | null,
  highScore: HighScore | null,
): void {
  const preset = QUALITY_PRESETS[state.quality];
  setPixelsPerCell(preset.pixelsPerCell);
  state.particles.cap = preset.particles;

  const { scale, ox, oy } = layout;
  const viewH = layout.viewHeight;
  const dpr = state.uiPixelRatio || state.pixelRatio;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = "#0c0907";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
  ctx.beginPath();
  ctx.rect(0, 0, VIEW_WIDTH, viewH);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  drawSky(ctx, state.cameraY, viewH);

  ctx.save();
  ctx.translate(-state.cameraX, -state.cameraY);

  ctx.fillStyle = "#1a100c";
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
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(canvas, cx * CHUNK_SIZE, cy * CHUNK_SIZE, CHUNK_SIZE, CHUNK_SIZE);
      }
      for (const pack of chunk.ores) {
        const lx = pack & 0xff;
        const ly = (pack >> 8) & 0xff;
        const cell = pack >> 16;
        const x = (chunk.cx * CHUNK_CELLS + lx + 0.5) * CELL;
        const y = (chunk.cy * CHUNK_CELLS + ly + 0.5) * CELL;
        const paint = materialPaint(cell);
        if (preset.orePulse && paint.glow) {
          ctx.save();
          ctx.globalAlpha = 0.22 + 0.2 * pulse;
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

  state.particles.draw(ctx);
  if (state.phase !== "title") {
    drawMiner(ctx, state.miner, state.phase === "playing" && !state.energy.isDepleted());
  }

  ctx.restore();

  const g = ctx.createLinearGradient(0, 0, 0, viewH);
  g.addColorStop(0, "rgba(0,0,0,0.12)");
  g.addColorStop(0.6, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.22)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_WIDTH, viewH);

  if (state.phase === "playing" || state.phase === "paused") {
    drawHud(ctx, state);
  }

  const menu = layoutMenuButtons(state.phase, viewH, state.safeView);
  if (state.phase === "title") drawTitle(ctx, highScore, viewH);
  if (state.phase === "paused") drawOverlayCard(ctx, "PAUSED", "The earth can wait.", viewH);
  if (state.phase === "gameover") drawGameOver(ctx, state, highScore, viewH);

  if (state.phase === "playing") {
    const pause = menu[0]!;
    ctx.save();
    roundRect(ctx, pause.x, pause.y, pause.w, pause.h, 10);
    ctx.fillStyle = "rgba(20, 14, 10, 0.55)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 230, 180, 0.7)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#f4e3c3";
    ctx.fillRect(pause.x + 16, pause.y + 12, 6, 24);
    ctx.fillRect(pause.x + 26, pause.y + 12, 6, 24);
    ctx.restore();

    const digs = layoutDigButtons(viewH, state.safeView);
    for (const b of digs) {
      const pressed =
        (b.id === "dig-left" && state.heldLeft) ||
        (b.id === "dig-forward" && state.heldForward) ||
        (b.id === "dig-right" && state.heldRight);
      drawHoldButton(ctx, b, pressed);
    }
  } else {
    for (const b of menu) drawButton(ctx, b, hoverId === b.id);
  }

  if (state.phase === "paused" || state.phase === "title") {
    for (const b of layoutQualityButtons(viewH, state.safeView, state.quality)) {
      const qid = qualityIdFromButton(b.id);
      drawButton(ctx, b, hoverId === b.id, false, qid === state.quality);
    }
    for (const b of layoutToggleButtons(viewH, state.phase)) {
      const on = b.id === "perf-toggle" ? state.showPerf : state.sfxOn;
      const labeled = { ...b, label: on ? `${b.label}  ON` : `${b.label}  OFF` };
      drawButton(ctx, labeled, hoverId === b.id, false, on);
    }
  }

  if (state.phase === "playing" && state.hintTime > 0) {
    const digs = layoutDigButtons(viewH, state.safeView);
    const top = digs[0] ? digs[0].y - 64 : viewH - 140;
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.hintTime);
    ctx.fillStyle = "rgba(20, 12, 8, 0.62)";
    roundRect(ctx, 24, top, VIEW_WIDTH - 48, 54, 12);
    ctx.fill();
    ctx.fillStyle = "#f7e7c6";
    ctx.font = "600 14px Trebuchet MS, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Swipe the beam, or hold 左挖 / 前挖 / 右挖", VIEW_WIDTH / 2, top + 27);
    ctx.restore();
  }

  if (state.phase === "playing" && state.invalidHint > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.invalidHint * 2);
    ctx.fillStyle = "rgba(80, 16, 12, 0.8)";
    const y = 110 + state.safeView.top;
    roundRect(ctx, 50, y, VIEW_WIDTH - 100, 36, 10);
    ctx.fill();
    ctx.fillStyle = "#ffd0c0";
    ctx.font = "700 14px Trebuchet MS, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      state.energy.isDepleted() ? "No energy" : "Dig inside the lamp beam",
      VIEW_WIDTH / 2,
      y + 18,
    );
    ctx.restore();
  }

  if (state.showPerf) drawPerfHud(ctx, state);
}

function drawHoldButton(ctx: CanvasRenderingContext2D, b: UiButton, pressed: boolean): void {
  ctx.save();
  roundRect(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.fillStyle = pressed ? "rgba(255, 230, 140, 0.92)" : "rgba(28, 18, 12, 0.72)";
  ctx.fill();
  ctx.strokeStyle = pressed ? "#fff4c2" : "rgba(255, 230, 180, 0.7)";
  ctx.lineWidth = pressed ? 3 : 2;
  ctx.stroke();
  ctx.fillStyle = pressed ? "#2a1a08" : "#f7e7c6";
  ctx.font = "700 22px Trebuchet MS, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.restore();
}

function drawHud(ctx: CanvasRenderingContext2D, state: GameState): void {
  const energy = state.energy.energy;
  const ratio = energy / state.energy.max;
  const x = 16 + state.safeView.left;
  const y = 18 + state.safeView.top;
  const w = 210;
  const h = 18;

  ctx.save();
  ctx.fillStyle = "rgba(16, 10, 8, 0.55)";
  roundRect(ctx, x - 6, y - 8, w + 12, 86, 12);
  ctx.fill();

  ctx.fillStyle = "#f4e3c3";
  ctx.font = "700 11px Trebuchet MS, Segoe UI, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("ENERGY", x, y - 2);

  roundRect(ctx, x, y + 4, w, h, 8);
  ctx.fillStyle = "#2a1c14";
  ctx.fill();
  const fillW = Math.max(0, w * ratio);
  if (fillW > 0) {
    const bar = ctx.createLinearGradient(x, 0, x + w, 0);
    if (ratio < 0.22) {
      bar.addColorStop(0, "#c84a32");
      bar.addColorStop(1, "#e09040");
    } else {
      bar.addColorStop(0, "#e0b03a");
      bar.addColorStop(1, "#7ac86a");
    }
    ctx.fillStyle = bar;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y + 4, fillW, h);
    ctx.clip();
    roundRect(ctx, x, y + 4, w, h, 8);
    ctx.fill();
    ctx.restore();
  }
  ctx.strokeStyle = "rgba(255, 230, 180, 0.45)";
  ctx.lineWidth = 1;
  roundRect(ctx, x, y + 4, w, h, 8);
  ctx.stroke();

  if (state.energy.isDepleted()) {
    ctx.fillStyle = "rgba(255, 120, 80, 0.85)";
    ctx.font = "700 10px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillText("NO ENERGY", x + w - 68, y - 2);
  }

  ctx.fillStyle = "#f4e3c3";
  ctx.font = "700 16px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillText(`DEPTH  ${formatDepth(state.depthMeters)}`, x, y + 42);
  ctx.fillText(`SCORE  ${state.energy.score}`, x, y + 64);
  ctx.restore();
}

function drawPerfHud(ctx: CanvasRenderingContext2D, state: GameState): void {
  const p = state.perf;
  const x = 16 + state.safeView.left;
  const y = 118 + state.safeView.top;
  ctx.save();
  ctx.fillStyle = "rgba(8, 6, 4, 0.72)";
  roundRect(ctx, x - 4, y - 4, 220, 118, 8);
  ctx.fill();
  ctx.fillStyle = "#b8f0c0";
  ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const lines = [
    `FPS ${p.fps.toFixed(1)}   frame ${p.frameMs.toFixed(2)} ms`,
    `phys ${p.physicsMs.toFixed(2)} ms   rend ${p.renderMs.toFixed(2)} ms`,
    `map  ${p.mapGenMs.toFixed(2)} ms`,
    `chunks ${p.chunkCount}   contours ${p.contourRebuilds}`,
    `quality ${QUALITY_PRESETS[state.quality].label}`,
  ];
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * 22));
  ctx.restore();
}

function drawTitle(ctx: CanvasRenderingContext2D, highScore: HighScore | null, viewH: number): void {
  ctx.save();
  ctx.fillStyle = "rgba(10, 6, 4, 0.28)";
  ctx.fillRect(0, 0, VIEW_WIDTH, viewH);

  ctx.fillStyle = "#f4e3c3";
  ctx.textAlign = "center";
  ctx.font = "700 18px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillText("A PHYSICS MINING GAME", VIEW_WIDTH / 2, 210);

  ctx.font = "800 52px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillStyle = "#f2c85a";
  ctx.fillText(GAME_TITLE, VIEW_WIDTH / 2, 272);
  ctx.font = "600 15px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillStyle = "#e8d2a8";
  ctx.fillText("Dig to move. Gravity does the rest.", VIEW_WIDTH / 2, 312);

  if (highScore && highScore.score > 0) {
    ctx.fillStyle = "#f4e3c3";
    ctx.font = "600 16px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillText(
      `Best  ${highScore.score}  /  ${Math.floor(highScore.depth)} m`,
      VIEW_WIDTH / 2,
      500,
    );
  }

  ctx.font = "600 12px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillStyle = "rgba(244, 227, 195, 0.8)";
  ctx.fillText(CREDIT_LINE, VIEW_WIDTH / 2, viewH - 64);
  ctx.font = "500 11px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillStyle = "rgba(244, 227, 195, 0.5)";
  ctx.fillText(STUDIO_CREDIT, VIEW_WIDTH / 2, viewH - 44);
  ctx.restore();
}

function drawOverlayCard(
  ctx: CanvasRenderingContext2D,
  title: string,
  sub: string,
  viewH: number,
): void {
  ctx.save();
  ctx.fillStyle = "rgba(8, 5, 3, 0.55)";
  ctx.fillRect(0, 0, VIEW_WIDTH, viewH);
  const top = Math.max(80, viewH * 0.22);
  roundRect(ctx, 40, top, VIEW_WIDTH - 80, Math.min(420, viewH * 0.58), 18);
  ctx.fillStyle = "rgba(28, 18, 12, 0.94)";
  ctx.fill();
  ctx.strokeStyle = "rgba(242, 200, 90, 0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#f2c85a";
  ctx.font = "800 32px Trebuchet MS, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, VIEW_WIDTH / 2, top + 70);
  ctx.fillStyle = "#e8d2a8";
  ctx.font = "600 15px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillText(sub, VIEW_WIDTH / 2, top + 104);
  ctx.restore();
}

function drawGameOver(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  highScore: HighScore | null,
  viewH: number,
): void {
  ctx.save();
  ctx.fillStyle = "rgba(8, 5, 3, 0.58)";
  ctx.fillRect(0, 0, VIEW_WIDTH, viewH);
  const top = Math.max(80, viewH * 0.18);
  roundRect(ctx, 32, top, VIEW_WIDTH - 64, Math.min(440, viewH * 0.62), 18);
  ctx.fillStyle = "rgba(28, 18, 12, 0.95)";
  ctx.fill();
  ctx.strokeStyle = "rgba(242, 200, 90, 0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#f2c85a";
  ctx.font = "800 34px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillText("GAME OVER", VIEW_WIDTH / 2, top + 70);
  ctx.fillStyle = "#e8d2a8";
  ctx.font = "600 15px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillText("Energy gone. The vein goes on.", VIEW_WIDTH / 2, top + 104);

  ctx.font = "700 20px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillStyle = "#f4e3c3";
  ctx.fillText(`Score   ${state.energy.score}`, VIEW_WIDTH / 2, top + 170);
  ctx.fillText(`Depth   ${formatDepth(state.depthMeters)}`, VIEW_WIDTH / 2, top + 206);

  const isBest =
    !!highScore &&
    highScore.score === state.energy.score &&
    state.energy.score > 0 &&
    state.newBest;
  if (isBest) {
    ctx.fillStyle = "#f0c45a";
    ctx.font = "800 18px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillText("NEW BEST", VIEW_WIDTH / 2, top + 252);
  } else if (highScore && highScore.score > 0) {
    ctx.fillStyle = "rgba(244, 227, 195, 0.8)";
    ctx.font = "600 14px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillText(`Best  ${highScore.score}`, VIEW_WIDTH / 2, top + 252);
  }

  ctx.fillStyle = "rgba(244, 227, 195, 0.55)";
  ctx.font = "500 12px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillText(CREDIT_LINE, VIEW_WIDTH / 2, top + 300);
  ctx.restore();
}
