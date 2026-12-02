import { describe, expect, it } from "vitest";
import { Game } from "../src/game/Game";
import { maxLoadedChunks } from "../src/game/constants";
import { makeTestPlatform } from "../src/platform/testPlatform";

describe("run smoke", () => {
  it("starts a run and steps a few seconds without exploding", () => {
    const game = new Game(makeTestPlatform(), 12345);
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
    expect(loaded).toBeGreaterThan(0);
    expect(loaded).toBeLessThanOrEqual(maxLoadedChunks());
  });

  it("spending all energy and waiting ends the run", () => {
    const game = new Game(makeTestPlatform(), 99);
    game.startRun(99);
    game.energy.energy = 0;
    for (let i = 0; i < 360; i++) {
      game.tick(1 / 60);
    }
    expect(game.phase).toBe("gameover");
    expect(game.endReason).toBe("ENERGY_DEPLETED");
  });

  it("pause freezes the miner and resume does not catch up background time", () => {
    const game = new Game(makeTestPlatform(), 7);
    game.startRun(7);
    for (let i = 0; i < 30; i++) game.tick(1 / 60);
    const x = game.miner.x;
    const y = game.miner.y;
    game.pause();
    expect(game.phase).toBe("paused");
    for (let i = 0; i < 120; i++) game.tick(1 / 60);
    expect(game.miner.x).toBe(x);
    expect(game.miner.y).toBe(y);
    game.resume();
    expect(game.phase).toBe("playing");
    expect(game["acc"]).toBe(0);
  });

  it("hiding the page pauses a run and showing it does not auto-resume", () => {
    const game = new Game(makeTestPlatform(), 3);
    game.startRun(3);
    game.handleVisibility(false);
    expect(game.phase).toBe("paused");
    expect(game.pausedByHide).toBe(true);
    game.handleVisibility(true);
    expect(game.phase).toBe("paused");
  });
});
