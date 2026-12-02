import {
  CELL,
  CHUNK_SIZE,
  CREDIT_LINE,
  DIG_HALF_ANGLE,
  DIG_RANGE,
  GAME_TITLE,
  STUDIO_CREDIT,
  SURFACE_Y,
  VIEW_HEIGHT,
  VIEW_WIDTH,
  WORLD_WIDTH,
} from "../game/constants";
import type { HighScore } from "../platform/types";
import type { GameState } from "../game/GameState";
import { isOre, materialPaint } from "../terrain/materials";
import { drawDigSector, drawMiner } from "./minerSprite";
import { getChunkCanvas } from "./textures";

export interface ViewLayout {
  scale: number;
  ox: number;
  oy: number;
  cssW: number;
  cssH: number;
}

export interface UiButton {
  id: "play" | "resume" | "restart" | "pause" | "again";
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export function computeLayout(cssW: number, cssH: number): ViewLayout {
  const scale = Math.min(cssW / VIEW_WIDTH, cssH / VIEW_HEIGHT);
  const ox = (cssW - VIEW_WIDTH * scale) / 2;
  const oy = (cssH - VIEW_HEIGHT * scale) / 2;
  return { scale, ox, oy, cssW, cssH };
}

export function cssToView(
  layout: ViewLayout,
  cssX: number,
  cssY: number,
): { x: number; y: number } | null {
  const x = (cssX - layout.ox) / layout.scale;
  const y = (cssY - layout.oy) / layout.scale;
  if (x < 0 || y < 0 || x > VIEW_WIDTH || y > VIEW_HEIGHT) return null;
  return { x, y };
}

export function viewToWorld(
  state: GameState,
  vx: number,
  vy: number,
): { x: number; y: number } {
  return { x: vx + state.cameraX, y: vy + state.cameraY };
}

export function hitButton(
  buttons: UiButton[],
  vx: number,
  vy: number,
): UiButton | null {
  for (const b of buttons) {
    if (vx >= b.x && vx <= b.x + b.w && vy >= b.y && vy <= b.y + b.h) return b;
  }
  return null;
}

export function layoutButtons(phase: GameState["phase"]): UiButton[] {
  const cx = VIEW_WIDTH / 2;
  if (phase === "title") {
    return [{ id: "play", x: cx - 110, y: 548, w: 220, h: 62, label: "PLAY" }];
  }
  if (phase === "paused") {
    return [
      { id: "resume", x: cx - 110, y: 380, w: 220, h: 58, label: "RESUME" },
      { id: "restart", x: cx - 110, y: 456, w: 220, h: 58, label: "RESTART" },
    ];
  }
  if (phase === "gameover") {
    return [{ id: "again", x: cx - 110, y: 560, w: 220, h: 62, label: "AGAIN" }];
  }
  return [{ id: "pause", x: VIEW_WIDTH - 56, y: 16, w: 40, h: 40, label: "II" }];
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

function drawSky(ctx: CanvasRenderingContext2D, camY: number): void {
  const skyBottom = SURFACE_Y - camY;
  const grad = ctx.createLinearGradient(0, -camY, 0, skyBottom + 80);
  grad.addColorStop(0, "#151028");
  grad.addColorStop(0.45, "#3a2a4a");
  grad.addColorStop(0.8, "#c9844a");
  grad.addColorStop(1, "#e8c07a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  // Soft hills along the horizon
  ctx.fillStyle = "#2a1810";
  ctx.beginPath();
  ctx.moveTo(0, skyBottom + 40);
  for (let x = 0; x <= VIEW_WIDTH; x += 16) {
    const h = Math.sin(x * 0.02) * 18 + Math.sin(x * 0.05 + 1) * 8;
    ctx.lineTo(x, skyBottom - 20 + h);
  }
  ctx.lineTo(VIEW_WIDTH, VIEW_HEIGHT);
  ctx.lineTo(0, VIEW_HEIGHT);
  ctx.fill();
}

function drawButton(
  ctx: CanvasRenderingContext2D,
  b: UiButton,
  hover: boolean,
): void {
  ctx.save();
  roundRect(ctx, b.x, b.y, b.w, b.h, 14);
  ctx.fillStyle = hover ? "#f0c45a" : "#e2b34a";
  ctx.fill();
  ctx.strokeStyle = "#6a4a12";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#2a1a08";
  ctx.font = "700 22px Trebuchet MS, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.restore();
}

function formatDepth(meters: number): string {
  if (meters < 10) return `${meters.toFixed(1)} m`;
  return `${Math.floor(meters)} m`;
}

export function renderGame(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  layout: ViewLayout,
  hoverId: string | null,
  highScore: HighScore | null,
): void {
  const { cssW, cssH, scale, ox, oy } = layout;
  const dpr = state.pixelRatio;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = "#0c0907";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
  ctx.beginPath();
  ctx.rect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.clip();

  drawSky(ctx, state.cameraY);

  ctx.save();
  ctx.translate(-state.cameraX, -state.cameraY);

  // Deep earth backdrop
  ctx.fillStyle = "#1a100c";
  ctx.fillRect(0, SURFACE_Y - 40, WORLD_WIDTH, 20000);

  const minCx = Math.max(0, Math.floor(state.cameraX / CHUNK_SIZE) - 1);
  const maxCx = Math.min(
    Math.floor((state.cameraX + VIEW_WIDTH) / CHUNK_SIZE) + 1,
    4,
  );
  const minCy = Math.floor(state.cameraY / CHUNK_SIZE) - 1;
  const maxCy = Math.floor((state.cameraY + VIEW_HEIGHT) / CHUNK_SIZE) + 1;

  const pulse = 0.5 + 0.5 * Math.sin(state.time * 3.4);
  for (let cy = minCy; cy <= maxCy; cy++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      const chunk = state.world.chunks.get(`${cx},${cy}`);
      if (!chunk) continue;
      const canvas = getChunkCanvas(state.world, chunk);
      ctx.drawImage(canvas, cx * CHUNK_SIZE, cy * CHUNK_SIZE);

      // Animated ore halo, cheap: 32x32 scan of visible chunks only.
      const size = Math.sqrt(chunk.cells.length);
      for (let ly = 0; ly < size; ly++) {
        for (let lx = 0; lx < size; lx++) {
          const cell = chunk.get(lx, ly);
          if (!isOre(cell)) continue;
          const paint = materialPaint(cell);
          if (!paint.glow) continue;
          const x = (chunk.cx * size + lx + 0.5) * CELL;
          const y = (chunk.cy * size + ly + 0.5) * CELL;
          ctx.save();
          ctx.globalAlpha = 0.25 + 0.35 * pulse;
          ctx.fillStyle = paint.glow;
          ctx.beginPath();
          ctx.arc(x, y, CELL * 1.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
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
  }

  state.particles.draw(ctx);
  if (state.phase !== "title") {
    drawMiner(ctx, state.miner, state.phase === "playing" && !state.energy.isDepleted());
  }

  ctx.restore();

  // Depth vignette
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
  g.addColorStop(0, "rgba(0,0,0,0.12)");
  g.addColorStop(0.6, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.22)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  if (state.phase === "playing" || state.phase === "paused") {
    drawHud(ctx, state);
  }

  const buttons = layoutButtons(state.phase);
  if (state.phase === "title") drawTitle(ctx, highScore);
  if (state.phase === "paused") drawOverlayCard(ctx, "PAUSED", "The earth can wait.");
  if (state.phase === "gameover") drawGameOver(ctx, state, highScore);

  if (state.phase === "playing") {
    const pause = buttons[0]!;
    ctx.save();
    roundRect(ctx, pause.x, pause.y, pause.w, pause.h, 10);
    ctx.fillStyle = "rgba(20, 14, 10, 0.55)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 230, 180, 0.7)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#f4e3c3";
    ctx.fillRect(pause.x + 12, pause.y + 10, 5, 20);
    ctx.fillRect(pause.x + 23, pause.y + 10, 5, 20);
    ctx.restore();
  } else {
    for (const b of buttons) drawButton(ctx, b, hoverId === b.id);
  }

  if (state.phase === "playing" && state.hintTime > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.hintTime);
    ctx.fillStyle = "rgba(20, 12, 8, 0.62)";
    roundRect(ctx, 36, VIEW_HEIGHT - 120, VIEW_WIDTH - 72, 54, 12);
    ctx.fill();
    ctx.fillStyle = "#f7e7c6";
    ctx.font = "600 15px Trebuchet MS, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Swipe inside the lamp beam to dig", VIEW_WIDTH / 2, VIEW_HEIGHT - 93);
    ctx.restore();
  }

  void cssW;
  void cssH;
}

function drawHud(ctx: CanvasRenderingContext2D, state: GameState): void {
  const energy = state.energy.energy;
  const ratio = energy / state.energy.max;
  const x = 16;
  const y = 18;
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

function drawTitle(ctx: CanvasRenderingContext2D, highScore: HighScore | null): void {
  ctx.save();
  ctx.fillStyle = "rgba(10, 6, 4, 0.28)";
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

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
  ctx.fillText(CREDIT_LINE, VIEW_WIDTH / 2, VIEW_HEIGHT - 64);
  ctx.font = "500 11px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillStyle = "rgba(244, 227, 195, 0.5)";
  ctx.fillText(STUDIO_CREDIT, VIEW_WIDTH / 2, VIEW_HEIGHT - 44);
  ctx.restore();
}

function drawOverlayCard(ctx: CanvasRenderingContext2D, title: string, sub: string): void {
  ctx.save();
  ctx.fillStyle = "rgba(8, 5, 3, 0.55)";
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  roundRect(ctx, 40, 250, VIEW_WIDTH - 80, 300, 18);
  ctx.fillStyle = "rgba(28, 18, 12, 0.94)";
  ctx.fill();
  ctx.strokeStyle = "rgba(242, 200, 90, 0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#f2c85a";
  ctx.font = "800 32px Trebuchet MS, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title, VIEW_WIDTH / 2, 320);
  ctx.fillStyle = "#e8d2a8";
  ctx.font = "600 15px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillText(sub, VIEW_WIDTH / 2, 354);
  ctx.restore();
}

function drawGameOver(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  highScore: HighScore | null,
): void {
  ctx.save();
  ctx.fillStyle = "rgba(8, 5, 3, 0.58)";
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  roundRect(ctx, 32, 200, VIEW_WIDTH - 64, 420, 18);
  ctx.fillStyle = "rgba(28, 18, 12, 0.95)";
  ctx.fill();
  ctx.strokeStyle = "rgba(242, 200, 90, 0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#f2c85a";
  ctx.font = "800 34px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillText("GAME OVER", VIEW_WIDTH / 2, 270);
  ctx.fillStyle = "#e8d2a8";
  ctx.font = "600 15px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillText("Energy gone. The vein goes on.", VIEW_WIDTH / 2, 304);

  ctx.font = "700 20px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillStyle = "#f4e3c3";
  ctx.fillText(`Score   ${state.energy.score}`, VIEW_WIDTH / 2, 370);
  ctx.fillText(`Depth   ${formatDepth(state.depthMeters)}`, VIEW_WIDTH / 2, 406);

  const isBest =
    !!highScore &&
    highScore.score === state.energy.score &&
    state.energy.score > 0 &&
    state.newBest;
  if (isBest) {
    ctx.fillStyle = "#f0c45a";
    ctx.font = "800 18px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillText("NEW BEST", VIEW_WIDTH / 2, 452);
  } else if (highScore && highScore.score > 0) {
    ctx.fillStyle = "rgba(244, 227, 195, 0.8)";
    ctx.font = "600 14px Trebuchet MS, Segoe UI, sans-serif";
    ctx.fillText(`Best  ${highScore.score}`, VIEW_WIDTH / 2, 452);
  }

  ctx.fillStyle = "rgba(244, 227, 195, 0.55)";
  ctx.font = "500 12px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillText(CREDIT_LINE, VIEW_WIDTH / 2, 500);
  ctx.restore();
}
