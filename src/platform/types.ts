/**
 * Thin platform adapter. The game core talks only to this interface so a later
 * WeChat mini-game port can swap `web.ts` for a `wx` implementation:
 *
 * - canvas: `wx.createCanvas()` / the main canvas
 * - frames: `canvas.requestAnimationFrame` (or `wx` frame callback)
 * - time: `Date.now()` or a high-res clock
 * - storage: `wx.getStorageSync` / `wx.setStorageSync`
 * - input: `wx.onTouchStart` / `Move` / `End` / `Cancel`
 *
 * Do not import DOM APIs from game, physics, terrain, or mining modules.
 */

export interface PointerSample {
  id: number;
  x: number;
  y: number;
  kind: "down" | "move" | "up" | "cancel";
}

export type PointerHandler = (sample: PointerSample) => void;

export interface PlatformAdapter {
  now(): number;
  requestFrame(cb: (timeMs: number) => void): number;
  cancelFrame(id: number): void;
  getStorage(key: string): string | null;
  setStorage(key: string, value: string): void;
  attachInput(canvas: HTMLCanvasElement, handler: PointerHandler): () => void;
  getPixelRatio(): number;
  getCssSize(canvas: HTMLCanvasElement): { width: number; height: number };
}

export interface HighScore {
  score: number;
  depth: number;
  at: number;
}
