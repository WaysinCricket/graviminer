/** Running performance counters for the optional HUD and benches. */
export class PerfStats {
  fps = 0;
  frameMs = 0;
  physicsMs = 0;
  renderMs = 0;
  mapGenMs = 0;
  chunkCount = 0;
  contourRebuilds = 0;

  private frames = 0;
  private fpsClock = 0;
  private frameAccum = 0;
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

  recordFrame(frameMs: number, physicsMs: number, renderMs: number, chunks: number, rebuilds: number): void {
    this.frames++;
    this.fpsClock += frameMs;
    this.frameAccum += frameMs;
    this.physicsAccum += physicsMs;
    this.renderAccum += renderMs;
    this.mapGenMs = this.mapAccum;
    this.chunkCount = chunks;
    this.contourRebuilds = rebuilds;
    this.rebuildsAccum += rebuilds;
    if (this.fpsClock >= 500) {
      this.fps = (this.frames * 1000) / this.fpsClock;
      this.frameMs = this.frameAccum / this.frames;
      this.physicsMs = this.physicsAccum / this.frames;
      this.renderMs = this.renderAccum / this.frames;
      this.frames = 0;
      this.fpsClock = 0;
      this.frameAccum = 0;
      this.physicsAccum = 0;
      this.renderAccum = 0;
      this.rebuildsAccum = 0;
    } else {
      this.frameMs = frameMs;
      this.physicsMs = physicsMs;
      this.renderMs = renderMs;
    }
  }
}

export function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}
