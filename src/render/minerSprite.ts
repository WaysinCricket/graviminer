import type { MinerBody } from "../physics/MinerBody";
import { createSurface } from "./context";

const SPRITE = 128;

type LampKey = "on" | "off";
const minerSheets = new Map<LampKey, OffscreenCanvas | HTMLCanvasElement>();

function paintMinerSheet(lampOn: boolean): OffscreenCanvas | HTMLCanvasElement | null {
  const key: LampKey = lampOn ? "on" : "off";
  const hit = minerSheets.get(key);
  if (hit) return hit;
  const surf = createSurface(SPRITE, SPRITE);
  if (!surf) return null;
  const { canvas, ctx } = surf;
  const r = 46;
  ctx.translate(SPRITE / 2, SPRITE / 2);
  // Local +y is facing (helmet / lamp).

  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(0, r * 0.15, r * 0.95, r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();

  const bodyGrad = ctx.createRadialGradient(-r * 0.25, -r * 0.2, 2, 0, 0, r);
  bodyGrad.addColorStop(0, "#f3d2a8");
  bodyGrad.addColorStop(1, "#c48958");
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#6a3d22";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = "#3a6ea5";
  ctx.beginPath();
  ctx.arc(0, r * 0.35, r * 0.78, 0.15, Math.PI - 0.15);
  ctx.fill();
  ctx.fillStyle = "#2a4e78";
  ctx.fillRect(-r * 0.22, -r * 0.15, r * 0.44, r * 0.7);

  ctx.fillStyle = "#f0c94a";
  ctx.beginPath();
  ctx.ellipse(0, r * 0.42, r * 0.78, r * 0.48, 0, Math.PI, 0, true);
  ctx.fill();
  ctx.strokeStyle = "#8a6a12";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#d4a62a";
  ctx.fillRect(-r * 0.78, r * 0.28, r * 1.56, r * 0.18);

  // Facing chevron on the helmet so orientation is obvious at a glance.
  ctx.fillStyle = "#3a2a08";
  ctx.beginPath();
  ctx.moveTo(0, r * 0.95);
  ctx.lineTo(r * 0.28, r * 0.48);
  ctx.lineTo(-r * 0.28, r * 0.48);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = lampOn ? "#fff4c2" : "#c8b888";
  ctx.beginPath();
  ctx.arc(0, r * 0.78, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#6a5a20";
  ctx.lineWidth = 2;
  ctx.stroke();
  if (lampOn) {
    ctx.fillStyle = "rgba(255, 240, 160, 0.7)";
    ctx.beginPath();
    ctx.arc(0, r * 0.78, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = "#2a1a12";
  ctx.beginPath();
  ctx.ellipse(-r * 0.22, r * 0.08, r * 0.1, r * 0.13, 0, 0, Math.PI * 2);
  ctx.ellipse(r * 0.22, r * 0.08, r * 0.1, r * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(-r * 0.18, r * 0.03, r * 0.04, 0, Math.PI * 2);
  ctx.arc(r * 0.26, r * 0.03, r * 0.04, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#8a4a32";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, r * 0.16, r * 0.18, 0.2, Math.PI - 0.2);
  ctx.stroke();

  minerSheets.set(key, canvas);
  return canvas;
}

/** Procedural cartoony miner — cached high-res sprite, rotated in world space. */
export function drawMiner(
  ctx: CanvasRenderingContext2D,
  body: MinerBody,
  lampOn: boolean,
): void {
  const sheet = paintMinerSheet(lampOn);
  const { x, y, radius: r, angle } = body;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-angle);
  if (sheet) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const size = r * 2.15;
    ctx.drawImage(sheet, -size / 2, -size / 2, size, size);
  } else {
    // Headless fallback: simple facing chevron so tests never need a canvas.
    ctx.fillStyle = "#e6b35a";
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff4c2";
    ctx.beginPath();
    ctx.moveTo(0, r * 1.05);
    ctx.lineTo(r * 0.4, r * 0.2);
    ctx.lineTo(-r * 0.4, r * 0.2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawDigSector(
  ctx: CanvasRenderingContext2D,
  body: MinerBody,
  range: number,
  halfAngle: number,
  active: boolean,
  blocked: boolean,
): void {
  const start = body.angle - halfAngle;
  const end = body.angle + halfAngle;
  const steps = 14;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(body.x, body.y);
  for (let i = 0; i <= steps; i++) {
    const t = start + ((end - start) * i) / steps;
    ctx.lineTo(body.x + Math.sin(t) * range, body.y + Math.cos(t) * range);
  }
  ctx.closePath();
  if (blocked) {
    ctx.fillStyle = "rgba(180, 50, 40, 0.14)";
    ctx.strokeStyle = "rgba(220, 90, 70, 0.7)";
  } else if (active) {
    ctx.fillStyle = "rgba(255, 220, 90, 0.16)";
    ctx.strokeStyle = "rgba(255, 230, 120, 0.9)";
  } else {
    ctx.fillStyle = "rgba(255, 230, 140, 0.08)";
    ctx.strokeStyle = "rgba(255, 236, 160, 0.45)";
  }
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.setLineDash(active ? [] : [5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.moveTo(body.x, body.y);
  ctx.lineTo(body.x + body.facingX * range, body.y + body.facingY * range);
  ctx.strokeStyle = blocked ? "rgba(220, 90, 70, 0.35)" : "rgba(255, 240, 180, 0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

export function drawReticle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  blocked: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = blocked ? "rgba(220, 90, 70, 0.95)" : "rgba(255, 236, 140, 0.95)";
  ctx.fillStyle = blocked ? "rgba(220, 90, 70, 0.2)" : "rgba(255, 236, 140, 0.2)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.lineTo(-5, 0);
  ctx.moveTo(5, 0);
  ctx.lineTo(12, 0);
  ctx.moveTo(0, -12);
  ctx.lineTo(0, -5);
  ctx.moveTo(0, 5);
  ctx.lineTo(0, 12);
  ctx.stroke();
  ctx.restore();
}
