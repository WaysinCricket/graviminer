import type { MinerBody } from "../physics/MinerBody";
import { laneChannel, type DigLane } from "../mining/DigSystem";
import { Color } from "../ui/tokens";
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
  // Local +y is facing (helmet / lamp). Flat geometric character, no gradients.

  // Body
  ctx.fillStyle = Color.minerBody;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
  ctx.fill();

  // Lower shade as a hard, flat split — reads as volume without a drop shadow.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = Color.minerShade;
  ctx.fillRect(-r, r * 0.08, r * 2, r);
  ctx.restore();

  // Overalls
  ctx.fillStyle = Color.minerSuit;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.92, 0.22, Math.PI - 0.22);
  ctx.lineTo(-r * 0.22, -r * 0.05);
  ctx.lineTo(r * 0.22, -r * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = Color.minerSuitDark;
  ctx.fillRect(-r * 0.16, -r * 0.08, r * 0.32, r * 0.7);

  // Helmet cap
  ctx.fillStyle = Color.minerHelm;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.42, r * 0.78, r * 0.5, 0, Math.PI, 0, true);
  ctx.fill();
  ctx.fillStyle = Color.minerHelmBand;
  ctx.fillRect(-r * 0.78, r * 0.28, r * 1.56, r * 0.14);

  // Facing chevron so orientation is obvious at a glance.
  ctx.fillStyle = Color.ink;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.92);
  ctx.lineTo(r * 0.22, r * 0.5);
  ctx.lineTo(-r * 0.22, r * 0.5);
  ctx.closePath();
  ctx.fill();

  // Lamp
  ctx.fillStyle = lampOn ? Color.lamp : Color.lampOff;
  ctx.beginPath();
  ctx.arc(0, r * 0.78, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
  if (lampOn) {
    ctx.fillStyle = "rgba(255, 246, 208, 0.55)";
    ctx.beginPath();
    ctx.arc(0, r * 0.78, r * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }

  // Face
  ctx.fillStyle = Color.minerEye;
  ctx.beginPath();
  ctx.arc(-r * 0.22, r * 0.04, r * 0.09, 0, Math.PI * 2);
  ctx.arc(r * 0.22, r * 0.04, r * 0.09, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = Color.minerSmile;
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, r * 0.12, r * 0.16, 0.25, Math.PI - 0.25);
  ctx.stroke();

  minerSheets.set(key, canvas);
  return canvas;
}

/** Cached geometric miner sprite, rotated in world space. Same physics body. */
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
    ctx.fillStyle = Color.minerBody;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = Color.minerHelm;
    ctx.beginPath();
    ctx.moveTo(0, r * 1.05);
    ctx.lineTo(r * 0.4, r * 0.2);
    ctx.lineTo(-r * 0.4, r * 0.2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export interface DigSectorStyle {
  active: boolean;
  blocked: boolean;
  heldLeft?: boolean;
  heldForward?: boolean;
  heldRight?: boolean;
}

/** Build the exact stadium / tunnel path used by digging and softlock. */
export function addLaneChannelPath(
  ctx: CanvasRenderingContext2D,
  body: MinerBody,
  lane: DigLane,
): void {
  const ch = laneChannel(body, lane);
  const r = ch.radius;
  const len = ch.range;
  ctx.save();
  ctx.translate(ch.ox, ch.oy);
  ctx.rotate(-ch.ang);
  ctx.moveTo(-r, 0);
  ctx.lineTo(-r, len);
  ctx.arc(0, len, r, Math.PI, 0, true);
  ctx.lineTo(r, 0);
  // Center lane is clipped to the forward half-plane: flat diameter at the
  // miner, no rear cap behind the body. Side tunnels keep a near cap, which
  // already lies in the miner's forward half-plane.
  if (lane === 0) {
    ctx.closePath();
  } else {
    ctx.arc(0, 0, r, 0, Math.PI, true);
    ctx.closePath();
  }
  ctx.restore();
}

/**
 * Visual indicator for hold-to-dig lanes. Geometry matches `pointInLaneChannel`
 * (minus cell slack, which is a cell-center tolerance, not a drawn outline).
 */
export function drawDigSector(
  ctx: CanvasRenderingContext2D,
  body: MinerBody,
  style: DigSectorStyle,
): void {
  const { active, blocked } = style;
  const held: { lane: DigLane; on: boolean }[] = [
    { lane: -1, on: !!style.heldLeft },
    { lane: 0, on: !!style.heldForward },
    { lane: 1, on: !!style.heldRight },
  ];
  const anyHeld = held.some((h) => h.on);

  if (blocked) {
    ctx.fillStyle = Color.sectorBlocked;
    ctx.strokeStyle = Color.sectorStrokeBlocked;
  } else if (active) {
    ctx.fillStyle = Color.sectorActive;
    ctx.strokeStyle = Color.sectorStrokeActive;
  } else {
    ctx.fillStyle = Color.sectorFill;
    ctx.strokeStyle = Color.sectorStroke;
  }

  // Draw side lanes first, then the wider center channel on top.
  const order: DigLane[] = [-1, 1, 0];
  for (const lane of order) {
    const isHeld = held.find((h) => h.lane === lane)?.on;
    const emphasize = isHeld || (!anyHeld && lane === 0);
    ctx.save();
    ctx.globalAlpha = emphasize ? 1 : 0.42;
    ctx.beginPath();
    addLaneChannelPath(ctx, body, lane);
    ctx.fill();
    ctx.lineWidth = emphasize ? 1.4 : 1;
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(body.x, body.y);
  ctx.lineTo(body.x + body.facingX * laneChannel(body, 0).range, body.y + body.facingY * laneChannel(body, 0).range);
  ctx.strokeStyle = blocked ? "rgba(212, 106, 90, 0.28)" : "rgba(255, 244, 220, 0.22)";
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
  ctx.strokeStyle = blocked ? Color.reticleBlocked : Color.reticle;
  ctx.fillStyle = blocked ? "rgba(212, 106, 90, 0.18)" : "rgba(255, 244, 220, 0.18)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
