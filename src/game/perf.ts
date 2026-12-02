/** Running performance counters for the optional HUD and benches. */
export class PerfStats {
  /** Frames per second from presentation timestamps (rAF intervals), not CPU work. */
  fps = 0;
  /** Mean presentation interval in milliseconds over the last sample window. */
  frameMs = 0;
  /** Mean CPU time spent in tick + render, milliseconds. */
  cpuMs = 0;
  physicsMs = 0;
  renderMs = 0;
  mapGenMs = 0;
  chunkCount = 0;
  contourRebuilds = 0;

  private frames = 0;
  private presentClock = 0;
  private presentAccum = 0;
  private cpuAccum = 0;
  private physicsAccum = 0;
  private renderAccum = 0;
  private mapAccum = 0;
  private rebuildsAccum = 0;

  beginFrame(): void {
    this.mapAccum = 0;
  }

  addMapGen(ms: number): void {
    if (ms > 0) this.mapAccum += ms;
  }

  /**
   * @param presentMs Elapsed time between rAF (or vsync) timestamps.
   * @param cpuMs CPU time for this frame's simulation + render, if measured.
   */
  recordFrame(
    presentMs: number,
    physicsMs: number,
    renderMs: number,
    chunks: number,
    rebuilds: number,
    cpuMs = 0,
  ): void {
    const present = Math.max(0, presentMs);
    this.frames++;
    this.presentClock += present;
    this.presentAccum += present;
    this.cpuAccum += Math.max(0, cpuMs);
    this.physicsAccum += physicsMs;
    this.renderAccum += renderMs;
    this.mapGenMs = this.mapAccum;
    this.chunkCount = chunks;
    this.contourRebuilds = rebuilds;
    this.rebuildsAccum += rebuilds;
    if (this.presentClock >= 500) {
      this.fps = this.presentClock > 0 ? (this.frames * 1000) / this.presentClock : 0;
      this.frameMs = this.presentAccum / this.frames;
      this.cpuMs = this.cpuAccum / this.frames;
      this.physicsMs = this.physicsAccum / this.frames;
      this.renderMs = this.renderAccum / this.frames;
      this.frames = 0;
      this.presentClock = 0;
      this.presentAccum = 0;
      this.cpuAccum = 0;
      this.physicsAccum = 0;
      this.renderAccum = 0;
      this.rebuildsAccum = 0;
    } else {
      this.frameMs = present;
      this.cpuMs = cpuMs;
      this.physicsMs = physicsMs;
      this.renderMs = renderMs;
    }
  }
}

export function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}
