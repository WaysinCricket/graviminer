/**
 * Thin platform adapter. The game core talks only to this interface so a later
 * WeChat mini-game port can swap `web.ts` for a `wx` implementation:
 *
 * - canvas / offscreen: `wx.createCanvas()` / `wx.createOffscreenCanvas()`
 * - frames: `canvas.requestAnimationFrame` (or the `wx` frame callback)
 * - time: `Date.now()` or a high-res clock
 * - storage: `wx.getStorageSync` / `wx.setStorageSync`
 * - input: `wx.onTouchStart` / `Move` / `End` / `Cancel`
 * - lifecycle: `wx.onShow` / `wx.onHide` / `wx.onAudioInterruption*`
 * - haptics: `wx.vibrateShort`
 *
 * Do not import DOM APIs from game, physics, terrain, or mining modules.
 */

export interface PointerSample {
  id: number;
  x: number;
  y: number;
  kind: "down" | "move" | "up" | "cancel" | "lost";
}

export type PointerHandler = (sample: PointerSample) => void;

export interface SafeArea {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface OffscreenSurface {
  canvas: OffscreenCanvas | HTMLCanvasElement;
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
}

export interface PlatformAdapter {
  now(): number;
  requestFrame(cb: (timeMs: number) => void): number;
  cancelFrame(id: number): void;
  getStorage(key: string): string | null;
  setStorage(key: string, value: string): void;
  attachInput(canvas: HTMLCanvasElement, handler: PointerHandler): () => void;
  getPixelRatio(): number;
  getCssSize(canvas: HTMLCanvasElement): { width: number; height: number };
  getSafeArea(): SafeArea;
  createOffscreen(width: number, height: number): OffscreenSurface | null;
  onVisibility(handler: (visible: boolean) => void): () => void;
  onResize(handler: () => void): () => void;
  vibrate(ms: number): void;
}

export interface HighScore {
  score: number;
  depth: number;
  at: number;
}
