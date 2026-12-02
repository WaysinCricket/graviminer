import type { MinerBody } from "../physics/MinerBody";

/** Procedural cartoony miner — no third-party art. */
export function drawMiner(
  ctx: CanvasRenderingContext2D,
  body: MinerBody,
  lampOn: boolean,
): void {
  const { x, y, radius: r, angle } = body;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-angle);
  // Local space: +y is toward the lamp / facing (world down when angle = 0).
  // After rotate(-angle), the local +y axis aligns with facing.

  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(0, r * 0.15, r * 0.95, r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();

  // Body
  const bodyGrad = ctx.createRadialGradient(-r * 0.25, -r * 0.2, 2, 0, 0, r);
  bodyGrad.addColorStop(0, "#f3d2a8");
  bodyGrad.addColorStop(1, "#c48958");
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#6a3d22";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Overalls
  ctx.fillStyle = "#3a6ea5";
  ctx.beginPath();
  ctx.arc(0, r * 0.35, r * 0.78, 0.15, Math.PI - 0.15);
  ctx.fill();
  ctx.fillStyle = "#2a4e78";
  ctx.fillRect(-r * 0.22, -r * 0.15, r * 0.44, r * 0.7);

  // Helmet (toward facing / +y in local)
  ctx.fillStyle = "#f0c94a";
  ctx.beginPath();
  ctx.ellipse(0, r * 0.42, r * 0.78, r * 0.48, 0, Math.PI, 0, true);
  ctx.fill();
  ctx.strokeStyle = "#8a6a12";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#d4a62a";
  ctx.fillRect(-r * 0.78, r * 0.28, r * 1.56, r * 0.18);

  // Lamp
  ctx.fillStyle = lampOn ? "#fff4c2" : "#c8b888";
  ctx.beginPath();
  ctx.arc(0, r * 0.72, r * 0.18, 0, Math.PI * 2);
  ctx.fill();
  if (lampOn) {
    ctx.fillStyle = "rgba(255, 240, 160, 0.55)";
    ctx.beginPath();
    ctx.arc(0, r * 0.72, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Eyes (on the "face" toward +y, slightly above the lamp)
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

  // Cheek smile
  ctx.strokeStyle = "#8a4a32";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, r * 0.16, r * 0.18, 0.2, Math.PI - 0.2);
  ctx.stroke();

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
  // World angles: facing is (sin θ, cos θ), so the canvas arc (from +x) needs care.
  // We'll stroke the sector with lines in world space instead of arc angles.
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

  // Lamp beam core
  ctx.beginPath();
  ctx.moveTo(body.x, body.y);
  ctx.lineTo(
    body.x + body.facingX * range,
    body.y + body.facingY * range,
  );
  ctx.strokeStyle = blocked
    ? "rgba(220, 90, 70, 0.35)"
    : "rgba(255, 240, 180, 0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}
