import { PARTICLE_CAP } from "../game/constants";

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
}

export class ParticleSystem {
  items: Particle[] = [];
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
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.items) {
      const a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = p.glow ? a : a * 0.85;
      if (p.glow) {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  clear(): void {
    this.items.length = 0;
  }
}
