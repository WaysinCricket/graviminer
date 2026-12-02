import type { OffscreenSurface, PlatformAdapter } from "../platform/types";

let platform: PlatformAdapter | null = null;
let ppc = 8;
let gen = 1;

export function bindRenderPlatform(p: PlatformAdapter | null): void {
  platform = p;
}

export function setPixelsPerCell(value: number): void {
  if (value !== ppc) {
    ppc = value;
    gen++;
  }
}

export function pixelsPerCell(): number {
  return ppc;
}

export function visualGeneration(): number {
  return gen;
}

export function createSurface(width: number, height: number): OffscreenSurface | null {
  return platform ? platform.createOffscreen(width, height) : null;
}

export function bumpVisualGeneration(): void {
  gen++;
}
