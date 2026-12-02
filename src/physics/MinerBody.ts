import {
  GRAVITY,
  MAX_SPEED,
  MAX_SPIN,
  MINER_ANGULAR_DRAG,
  MINER_LINEAR_DRAG,
  MINER_MASS,
  MINER_RADIUS,
} from "../game/constants";

/**
 * Single 2D rigid body for the miner.
 * Angle 0 faces down (+y). Positive angle rotates toward +x.
 * Torque convention (y-down): τ = ry*Fx - rx*Fy so rightward sliding on a floor
 * produces clockwise spin (negative ω), which is correct for rolling right.
 */
export class MinerBody {
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  angle = 0;
  omega = 0;
  radius: number;
  mass: number;
  invMass: number;
  inertia: number;
  invInertia: number;
  /** True after the last collision pass if a supporting contact existed. */
  grounded = false;

  constructor(
    x: number,
    y: number,
    radius = MINER_RADIUS,
    mass = MINER_MASS,
  ) {
    this.x = x;
    this.y = y;
    this.radius = radius;
    this.mass = mass;
    this.invMass = mass > 0 ? 1 / mass : 0;
    this.inertia = 0.5 * mass * radius * radius;
    this.invInertia = this.inertia > 0 ? 1 / this.inertia : 0;
  }

  get facingX(): number {
    return Math.sin(this.angle);
  }

  get facingY(): number {
    return Math.cos(this.angle);
  }

  applyImpulse(jx: number, jy: number, px: number, py: number): void {
    this.vx += jx * this.invMass;
    this.vy += jy * this.invMass;
    const rx = px - this.x;
    const ry = py - this.y;
    this.omega += this.invInertia * (ry * jx - rx * jy);
  }

  integrate(dt: number, gravity = GRAVITY): void {
    this.vy += gravity * dt;
    const lin = Math.max(0, 1 - MINER_LINEAR_DRAG * dt);
    this.vx *= lin;
    this.vy *= Math.max(0, 1 - MINER_LINEAR_DRAG * 0.35 * dt);
    this.omega *= Math.max(0, 1 - MINER_ANGULAR_DRAG * dt);

    const speed = Math.hypot(this.vx, this.vy);
    if (speed > MAX_SPEED) {
      const s = MAX_SPEED / speed;
      this.vx *= s;
      this.vy *= s;
    }
    if (this.omega > MAX_SPIN) this.omega = MAX_SPIN;
    else if (this.omega < -MAX_SPIN) this.omega = -MAX_SPIN;

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.angle += this.omega * dt;
  }

  velocityAt(px: number, py: number): { x: number; y: number } {
    const rx = px - this.x;
    const ry = py - this.y;
    // ω × r in this convention: (-ω * ry? wait)
    // v = v_cm + ω × r. With τ = ry Fx - rx Fy, positive ω is CCW in y-down
    // which is from +x toward +y. Then ω × r = (-ω * ry, ω * rx)? 
    // Standard y-up: ωẑ × (rx, ry) = (-ω ry, ω rx).
    // y-down with our opposite torque sign... For rolling consistency we used
    // Δω = invI * (ry jx - rx jy). The matching velocity is:
    // v = v_cm + ( -ω * ry, ω * rx ) if we used standard... let me check rolling.
    // Contact at bottom r=(0,R). Clockwise ω < 0. We want contact vel from spin
    // to point left for rolling right? Rolling right, clockwise, bottom vel relative = left = -x.
    // If ω < 0, and v_spin = (-ω * ry, ω * rx) = (-ω * R, 0). ω negative ⇒ -ω*R > 0, that's +x. WRONG.
    // So we need v_spin = (ω * ry, -ω * rx). ω < 0, ry=R: (ω R, 0) < 0, that's -x. YES.
    return {
      x: this.vx + this.omega * ry,
      y: this.vy - this.omega * rx,
    };
  }
}
