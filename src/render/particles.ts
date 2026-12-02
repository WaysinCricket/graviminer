import { PARTICLE_CAP } from "../game/constants";
import { materialPaint } from "../terrain/materials";
import { COLLECT_DURATION_S, collectScaleAt } from "../ui/tokens";
import { getGemSprite } from "./textures";

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  glow: boolean;
  shard?: boolean;
}

export interface CollectFx {
  x: number;
  y: number;
  cell: number;
  age: number;
  duration: number;
}

export class ParticleSystem {
  items: Particle[] = [];
  collects: CollectFx[] = [];
  cap = PARTICLE_CAP;

  spawnDust(x: number, y: number, color: string, count = 3): void {
    for (let i = 0; i < count; i++) {
      this.push({
        x: x + (Math.random() - 0.5) * 6,
        y: y + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 70,
        vy: -20 - Math.random() * 50,
        life: 0.25 + Math.random() * 0.35,
        max: 0.6,
        size: 1.5 + Math.random() * 2.4,
        color,
        glow: false,
      });
    }
  }

  spawnSpark(x: number, y: number, color: string, count = 10): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * 120;
      this.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.35 + Math.random() * 0.35,
        max: 0.7,
        size: 1.8 + Math.random() * 2.2,
        color,
        glow: true,
      });
    }
  }

  /**
   * Ore pickup: the crystal scales up, shrinks, and pops. A few shard
   * particles ride along. Cheap — no blur, no extra canvases.
   */
  spawnCollect(x: number, y: number, cell: number, shards = 5): void {
    this.collects.push({ x, y, cell, age: 0, duration: COLLECT_DURATION_S });
    if (this.collects.length > 12) this.collects.shift();
    const paint = materialPaint(cell);
    const n = Math.max(0, Math.min(8, shards));
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
      const s = 36 + Math.random() * 70;
      this.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 20,
        life: 0.22 + Math.random() * 0.2,
        max: 0.42,
        size: 2 + Math.random() * 2.2,
        color: i % 2 === 0 ? paint.fill : paint.speckle,
        glow: false,
        shard: true,
      });
    }
  }

  private push(p: Particle): void {
    p.max = p.life;
    const cap = this.cap > 0 ? this.cap : PARTICLE_CAP;
    while (this.items.length >= cap) this.items.shift();
    this.items.push(p);
  }

  update(dt: number): void {
    const g = 420;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i]!;
      p.vy += g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.items.splice(i, 1);
    }
    for (let i = this.collects.length - 1; i >= 0; i--) {
      const c = this.collects[i]!;
      c.age += dt;
      if (c.age >= c.duration) this.collects.splice(i, 1);
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.items) {
      const a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = p.glow ? a : a * 0.9;
      ctx.fillStyle = p.color;
      if (p.shard) {
        const s = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - s);
        ctx.lineTo(p.x + s * 0.7, p.y);
        ctx.lineTo(p.x, p.y + s);
        ctx.lineTo(p.x - s * 0.7, p.y);
        ctx.closePath();
        ctx.fill();
      } else {
        if (p.glow) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    this.drawCollects(ctx);
  }

  private drawCollects(ctx: CanvasRenderingContext2D): void {
    for (const c of this.collects) {
      const scale = collectScaleAt(c.age);
      if (scale <= 0.02) continue;
      const gem = getGemSprite(c.cell);
      const size = 22 * scale;
      ctx.save();
      ctx.translate(c.x, c.y);
      if (gem) {
        ctx.drawImage(gem, -size / 2, -size / 2, size, size);
      } else {
        const paint = materialPaint(c.cell);
        ctx.fillStyle = paint.fill;
        ctx.beginPath();
        ctx.moveTo(0, -size / 2);
        ctx.lineTo(size * 0.35, 0);
        ctx.lineTo(0, size / 2);
        ctx.lineTo(-size * 0.35, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  clear(): void {
    this.items.length = 0;
    this.collects.length = 0;
  }
}

export { collectScaleAt, COLLECT_DURATION_S };
