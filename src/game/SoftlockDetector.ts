import { queryLegalDig, type LegalDigQuery } from "../mining/DigSystem";
import type { EnergySystem } from "../mining/EnergySystem";
import type { MinerBody } from "../physics/MinerBody";
import type { TerrainWorld } from "../terrain/TerrainWorld";
import {
  SOFTLOCK_CHECK_INTERVAL,
  SOFTLOCK_PROGRESS_DISTANCE,
  SOFTLOCK_PROGRESS_HOLD,
  SOFTLOCK_PROMPT_TIME,
  SOFTLOCK_STILL_SPEED,
  SOFTLOCK_TRAP_TIME,
} from "./constants";

export type SoftlockAction = "none" | "trapped" | "prompt";

export interface SoftlockSample {
  body: MinerBody;
  world: TerrainWorld;
  energy: EnergySystem;
  /** Player is holding a dig button or a swipe. */
  attempting: boolean;
  /** At least one cell was actually erased this tick. */
  dug: boolean;
  score: number;
  /** Player pose assist is engaged; spin may be a righting torque, not travel. */
  assisting?: boolean;
  /**
   * A one-shot pose recovery is engaged or about to start. The trap
   * countdown waits for that attempt to finish before confirming escape
   * is impossible.
   */
  recovering?: boolean;
}

/**
 * Independent softlock / deadlock detector. Terrain queries are read-only and
 * run about four times per second. Timers freeze when `active` is false
 * (pause, settings, background).
 */
export class SoftlockDetector {
  trapElapsed = 0;
  attemptElapsed = 0;
  promptVisible = false;
  queryCount = 0;
  lastQuery: LegalDigQuery | null = null;

  private checkAcc = 0;
  private didInitialCheck = false;
  private anchorX = 0;
  private anchorY = 0;
  private anchorScore = 0;
  private hasAnchor = false;
  private awayTime = 0;

  /** Seconds left on the confirmed-trap countdown, or 0 if it is not armed. */
  get trapCountdown(): number {
    if (this.trapElapsed <= 0 || this.trapElapsed >= SOFTLOCK_TRAP_TIME) return 0;
    return SOFTLOCK_TRAP_TIME - this.trapElapsed;
  }

  get trapArmed(): boolean {
    return this.trapElapsed > 0 && this.trapElapsed < SOFTLOCK_TRAP_TIME;
  }

  reset(): void {
    this.trapElapsed = 0;
    this.attemptElapsed = 0;
    this.promptVisible = false;
    this.queryCount = 0;
    this.lastQuery = null;
    this.checkAcc = 0;
    this.didInitialCheck = false;
    this.hasAnchor = false;
    this.awayTime = 0;
  }

  dismissPrompt(): void {
    this.promptVisible = false;
    this.attemptElapsed = 0;
  }

  /**
   * @param active When false (paused / hidden / not playing), timers freeze and
   * no queries run.
   */
  update(sample: SoftlockSample, dt: number, active: boolean): SoftlockAction {
    if (!active) return "none";

    const { body, energy } = sample;
    if (!this.hasAnchor) this.markProgress(sample);

    const progressed = this.noteProgress(sample, dt);
    if (progressed) {
      this.markProgress(sample);
      this.attemptElapsed = 0;
      this.promptVisible = false;
    }

    this.checkAcc += dt;
    const due = !this.didInitialCheck || this.checkAcc >= SOFTLOCK_CHECK_INTERVAL;
    if (due) {
      if (this.didInitialCheck) this.checkAcc -= SOFTLOCK_CHECK_INTERVAL;
      if (this.checkAcc > SOFTLOCK_CHECK_INTERVAL) this.checkAcc = 0;
      this.didInitialCheck = true;
      this.lastQuery = queryLegalDig(sample.world, body, energy);
      this.queryCount++;
    }

    const speed = Math.hypot(body.vx, body.vy);
    // In-place spin is not travel. Linear speed alone decides stillness.
    const still = speed <= SOFTLOCK_STILL_SPEED;
    // Free fall is excluded because a falling miner is not "still". Contact
    // flicker / slop bounce must not reset a confirmed trap, so we do not
    // require body.grounded on every frame.
    const hasLegal = this.lastQuery?.hasLegal === true;
    // Energy at zero is owned by the energy-grace settlement, not TRAPPED.
    // Residual energy that cannot pay for any legal dig can still trap.
    // A live pose-recovery attempt is given its full window before we
    // confirm that escape is impossible.
    const recovering = !!sample.recovering || !!sample.assisting;
    const confirmed =
      still && !hasLegal && energy.energy > 0 && this.lastQuery !== null && !recovering;

    if (recovering) {
      // Freeze the countdown; do not reset it, and do not arm it yet.
    } else if (confirmed) {
      this.trapElapsed += dt;
      if (this.trapElapsed >= SOFTLOCK_TRAP_TIME) {
        this.promptVisible = false;
        return "trapped";
      }
    } else {
      this.trapElapsed = 0;
    }

    if (confirmed) {
      // A confirmed trap ends in 3s; do not also surface the 8s prompt.
      return "none";
    }

    if (!progressed && sample.attempting) {
      this.attemptElapsed += dt;
      if (this.attemptElapsed >= SOFTLOCK_PROMPT_TIME && !this.promptVisible) {
        this.promptVisible = true;
        return "prompt";
      }
    } else if (!sample.attempting) {
      this.attemptElapsed = 0;
      // Leaving the attempt also hides a prompt that is no longer relevant.
      // Keep it visible if it was already shown this streak? Hide after idle:
      // a rest is not a suspected deadlock.
      if (this.promptVisible && !still) this.promptVisible = false;
      if (this.promptVisible && !sample.attempting) {
        // Stay visible briefly so a finger lift does not dismiss it instantly;
        // actually the spec is "持续尝试", so once they stop, drop the prompt.
        this.promptVisible = false;
      }
    }

    return "none";
  }

  /**
   * Real escape progress: collected score, or a committed net displacement
   * away from the progress home. In-place spin, slight back-and-forth,
   * pose-assist motion, and digging that does not move the miner do not
   * count.
   */
  private noteProgress(sample: SoftlockSample, dt: number): boolean {
    if (sample.assisting || sample.recovering) {
      this.awayTime = 0;
      return false;
    }
    if (sample.score > this.anchorScore) return true;
    const dx = sample.body.x - this.anchorX;
    const dy = sample.body.y - this.anchorY;
    if (Math.hypot(dx, dy) >= SOFTLOCK_PROGRESS_DISTANCE) {
      this.awayTime += dt;
      return this.awayTime >= SOFTLOCK_PROGRESS_HOLD;
    }
    this.awayTime = 0;
    return false;
  }

  private markProgress(sample: SoftlockSample): void {
    this.anchorX = sample.body.x;
    this.anchorY = sample.body.y;
    this.anchorScore = sample.score;
    this.hasAnchor = true;
    this.awayTime = 0;
  }
}
