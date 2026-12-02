import { REPLAY_HZ, REPLAY_WINDOW } from "./constants";

export interface ReplaySample {
  t: number;
  x: number;
  y: number;
  angle: number;
  digging: boolean;
}

export type ReplayEventKind = "blast" | "collapse" | "resonance" | "collect";

export interface ReplayEvent {
  t: number;
  kind: ReplayEventKind;
  magnitude: number;
  x: number;
  y: number;
}

export interface ReplayClip {
  start: number;
  duration: number;
  samples: ReplaySample[];
  events: ReplayEvent[];
  reason: string;
}

/**
 * Records a compact pose + dig-input stream. Best-moment clips are a 3s window
 * scored from events (blast / collapse / resonance) and motion — not video.
 */
export class ReplayRecorder {
  samples: ReplaySample[] = [];
  events: ReplayEvent[] = [];
  clip: ReplayClip | null = null;
  playT = 0;
  playing = false;
  private acc = 0;
  private readonly dt = 1 / REPLAY_HZ;

  reset(): void {
    this.samples = [];
    this.events = [];
    this.clip = null;
    this.playT = 0;
    this.playing = false;
    this.acc = 0;
  }

  record(
    dt: number,
    pose: { x: number; y: number; angle: number; digging: boolean },
  ): void {
    this.acc += dt;
    while (this.acc >= this.dt) {
      this.acc -= this.dt;
      const t = this.samples.length * this.dt;
      this.samples.push({
        t,
        x: pose.x,
        y: pose.y,
        angle: pose.angle,
        digging: pose.digging,
      });
    }
  }

  note(kind: ReplayEventKind, magnitude: number, x: number, y: number): void {
    const t = this.samples.length ? this.samples[this.samples.length - 1]!.t : 0;
    this.events.push({ t, kind, magnitude, x, y });
  }

  finalize(): ReplayClip {
    const duration = this.samples.length ? this.samples[this.samples.length - 1]!.t : 0;
    const window = Math.min(REPLAY_WINDOW, Math.max(0.5, duration));
    let bestStart = Math.max(0, duration - window);
    let bestScore = -1;
    let bestReason = "depth";
    const step = 0.15;
    for (let start = 0; start <= Math.max(0, duration - window) + 1e-6; start += step) {
      const end = start + window;
      let score = 0;
      let reason = "run";
      let bestEvt = 0;
      for (const ev of this.events) {
        if (ev.t < start || ev.t > end) continue;
        const w =
          ev.kind === "blast" || ev.kind === "collapse"
            ? ev.magnitude * 2
            : ev.kind === "resonance"
              ? ev.magnitude * 8
              : ev.magnitude * 0.4;
        score += w;
        if (w > bestEvt) {
          bestEvt = w;
          reason = ev.kind;
        }
      }
      // Motion / depth change in the window keeps quiet runs from being empty.
      const a = sampleAt(this.samples, start);
      const b = sampleAt(this.samples, end);
      if (a && b) {
        score += Math.hypot(b.x - a.x, b.y - a.y) * 0.05;
        score += Math.max(0, b.y - a.y) * 0.08;
      }
      if (score > bestScore) {
        bestScore = score;
        bestStart = start;
        bestReason = reason;
      }
    }
    const samples = this.samples.filter((s) => s.t >= bestStart - 1e-6 && s.t <= bestStart + window + 1e-6);
    const events = this.events.filter((e) => e.t >= bestStart - 1e-6 && e.t <= bestStart + window + 1e-6);
    this.clip = {
      start: bestStart,
      duration: window,
      samples: samples.map((s) => ({ ...s, t: s.t - bestStart })),
      events: events.map((e) => ({ ...e, t: e.t - bestStart })),
      reason: bestReason,
    };
    this.playT = 0;
    this.playing = this.clip.samples.length > 1;
    return this.clip;
  }

  tickPlayback(dt: number): void {
    if (!this.playing || !this.clip) return;
    this.playT += dt;
    if (this.playT > this.clip.duration) {
      this.playT = 0; // loop the highlight
    }
  }

  poseAt(t: number = this.playT): ReplaySample | null {
    if (!this.clip || this.clip.samples.length === 0) return null;
    return sampleAt(this.clip.samples, t);
  }
}

export function sampleAt(samples: ReplaySample[], t: number): ReplaySample | null {
  if (!samples.length) return null;
  if (t <= samples[0]!.t) return samples[0]!;
  const last = samples[samples.length - 1]!;
  if (t >= last.t) return last;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid]!.t <= t) lo = mid;
    else hi = mid;
  }
  const a = samples[lo]!;
  const b = samples[hi]!;
  const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
  return {
    t,
    x: a.x + (b.x - a.x) * u,
    y: a.y + (b.y - a.y) * u,
    angle: a.angle + (b.angle - a.angle) * u,
    digging: u < 0.5 ? a.digging : b.digging,
  };
}
