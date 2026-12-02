import type { PlatformAdapter } from "./types";

/** Headless adapter for unit tests and benches. */
export function makeTestPlatform(overrides: Partial<PlatformAdapter> = {}): PlatformAdapter {
  return {
    now: () => 1000,
    requestFrame: () => 0,
    cancelFrame: () => {},
    getStorage: () => null,
    setStorage: () => {},
    attachInput: () => () => {},
    getPixelRatio: () => 1,
    getCssSize: () => ({ width: 390, height: 844 }),
    getSafeArea: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    createOffscreen: () => null,
    onVisibility: () => () => {},
    onResize: () => () => {},
    vibrate: () => {},
    ...overrides,
  };
}
