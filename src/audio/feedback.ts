import type { PlatformAdapter } from "../platform/types";

/**
 * Optional original SFX (Web Audio oscillators, no samples) and short haptics.
 * Nothing is fetched and no paid assets are used.
 */
export class Feedback {
  sfx = true;
  haptics = true;
  private ctx: AudioContext | null = null;
  private readonly platform: PlatformAdapter;

  constructor(platform: PlatformAdapter) {
    this.platform = platform;
  }

  private audio(): AudioContext | null {
    if (!this.sfx) return null;
    const g = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const AC = g.AudioContext ?? g.webkitAudioContext;
    if (!AC) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private blip(freq: number, duration: number, gain: number, type: OscillatorType = "square"): void {
    const ctx = this.audio();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      g.gain.setValueAtTime(gain, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // Audio may be blocked until a gesture; ignore.
    }
  }

  dig(): void {
    this.blip(140, 0.03, 0.03, "triangle");
  }

  ore(): void {
    this.blip(520, 0.08, 0.06, "square");
    if (this.haptics) this.platform.vibrate(18);
  }

  invalid(): void {
    this.blip(90, 0.07, 0.04, "sawtooth");
  }

  button(): void {
    this.blip(240, 0.025, 0.03, "square");
    if (this.haptics) this.platform.vibrate(8);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
