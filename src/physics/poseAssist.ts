import {
  POSE_ASSIST_DONE_ANGLE,
  POSE_ASSIST_AIRBORNE_GRACE,
  POSE_ASSIST_INTERRUPT_SPEED,
  POSE_ASSIST_INVERT_ANGLE,
  POSE_ASSIST_MAX_OMEGA,
  POSE_ASSIST_STILL_OMEGA,
  POSE_ASSIST_STILL_SPEED,
  POSE_ASSIST_STILL_TIME,
  POSE_ASSIST_TORQUE,
} from "../game/constants";
import type { MinerBody } from "./MinerBody";

/**
 * Signed error from upright (angle 0 = facing down) in (-π, π].
 * At exact 180° inversion the shortest way is undefined, so `prefer`
 * picks a consistent rotation direction and is held until the miner
 * leaves the singularity.
 */
export function uprightError(angle: number, prefer: 1 | -1 = 1): number {
  const a = Math.atan2(Math.sin(angle), Math.cos(angle));
  if (Math.abs(Math.abs(a) - Math.PI) < 1e-5) return prefer * Math.PI;
  return a;
}

/**
 * Mild passive uprighting for the player miner only. Applies a limited
 * torque when the body is grounded, severely inverted, and has been still
 * for a short beat. Never writes angle or position. Callers must not run
 * this on explosive charges or loose rocks, and it no-ops on ice.
 */
export class PoseAssist {
  stillTime = 0;
  airborneTime = 0;
  engaged = false;
  prefer: 1 | -1 = 1;

  reset(): void {
    this.stillTime = 0;
    this.airborneTime = 0;
    this.engaged = false;
    this.prefer = 1;
  }

  apply(body: MinerBody, dt: number): void {
    if (body.icy) {
      this.stillTime = 0;
      this.airborneTime = 0;
      this.engaged = false;
      return;
    }

    if (body.grounded) this.airborneTime = 0;
    else this.airborneTime += dt;
    // Contact slop can lift the miner for a couple of frames; that is not a fall.
    const supported = this.airborneTime <= POSE_ASSIST_AIRBORNE_GRACE;

    const wrapped = Math.atan2(Math.sin(body.angle), Math.cos(body.angle));
    if (Math.abs(Math.abs(wrapped) - Math.PI) > 0.05 && Math.abs(wrapped) > 1e-6) {
      this.prefer = wrapped >= 0 ? 1 : -1;
    }

    const error = uprightError(body.angle, this.prefer);
    const absErr = Math.abs(error);
    const speed = Math.hypot(body.vx, body.vy);
    const inverted = absErr >= POSE_ASSIST_INVERT_ANGLE;
    const still =
      speed <= POSE_ASSIST_STILL_SPEED && Math.abs(body.omega) <= POSE_ASSIST_STILL_OMEGA;

    if (this.engaged) {
      if (
        !supported ||
        body.icy ||
        speed > POSE_ASSIST_INTERRUPT_SPEED ||
        absErr <= POSE_ASSIST_DONE_ANGLE
      ) {
        this.engaged = false;
        this.stillTime = 0;
      }
    } else if (supported && inverted && still) {
      this.stillTime += dt;
      if (this.stillTime >= POSE_ASSIST_STILL_TIME) this.engaged = true;
    } else {
      this.stillTime = 0;
    }

    if (!this.engaged) return;

    const tau = -POSE_ASSIST_TORQUE * Math.sign(error || this.prefer);
    if (tau === 0) return;
    if (Math.sign(tau) === Math.sign(body.omega) && Math.abs(body.omega) >= POSE_ASSIST_MAX_OMEGA) {
      return;
    }
    body.omega += tau * body.invInertia * dt;
  }
}
