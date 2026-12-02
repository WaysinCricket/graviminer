import { describe, expect, it } from "vitest";
import { Game } from "../src/game/Game";
import { WORLD_CHUNKS_X, KEEP_CHUNKS_ABOVE, KEEP_CHUNKS_BELOW } from "../src/game/constants";
import type { PlatformAdapter } from "../src/platform/types";

const fake: PlatformAdapter = {
  now: () => 1000,
  requestFrame: () => 0,
  cancelFrame: () => {},
  getStorage: () => null,
  setStorage: () => {},
  attachInput: () => () => {},
  getPixelRatio: () => 1,
  getCssSize: () => ({ width: 390, height: 844 }),
};

describe("run smoke", () => {
  it("starts a run and steps a few seconds without exploding", () => {
    const game = new Game(fake, 12345);
    expect(game.phase).toBe("title");
    game.startRun(12345);
    expect(game.phase).toBe("playing");
    for (let i = 0; i < 240; i++) {
      game.tick(1 / 60);
    }
    expect(game.phase).toBe("playing");
    expect(Number.isFinite(game.miner.x)).toBe(true);
    expect(Number.isFinite(game.miner.y)).toBe(true);
    expect(Number.isFinite(game.miner.angle)).toBe(true);
    expect(game.miner.y).toBeGreaterThan(0);
    const loaded = game.world.loadedCount();
    const cap = WORLD_CHUNKS_X * (KEEP_CHUNKS_ABOVE + KEEP_CHUNKS_BELOW + 1);
    expect(loaded).toBeGreaterThan(0);
    expect(loaded).toBeLessThanOrEqual(cap);
  });

  it("spending all energy and waiting ends the run", () => {
    const game = new Game(fake, 99);
    game.startRun(99);
    game.energy.energy = 0;
    for (let i = 0; i < 200; i++) {
      game.tick(1 / 60);
    }
    expect(game.phase).toBe("gameover");
  });
});
