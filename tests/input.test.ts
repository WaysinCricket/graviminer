import { describe, expect, it } from "vitest";
import { Game } from "../src/game/Game";
import { VIEW_WIDTH } from "../src/game/constants";
import { makeTestPlatform } from "../src/platform/testPlatform";
import { layoutDigButtons, viewToWorld } from "../src/ui/layout";

function play(seed = 11): Game {
  const game = new Game(makeTestPlatform(), seed);
  game.startRun(seed);
  return game;
}

describe("input coordinates", () => {
  it("updates a held swipe's world point when the camera moves", () => {
    const game = play(11);
    const vx = VIEW_WIDTH / 2;
    const vy = 300;
    game.handlePointer(1, "down", vx, vy);
    game.syncSwipeWorldFromCamera();
    const before = viewToWorld(game.cameraX, game.cameraY, vx, vy);
    expect(game.pointerWorldX).toBeCloseTo(before.x, 6);
    expect(game.pointerWorldY).toBeCloseTo(before.y, 6);

    game.cameraY += 48;
    game.cameraX += 12;
    game.syncSwipeWorldFromCamera();
    const after = viewToWorld(game.cameraX, game.cameraY, vx, vy);
    expect(game.pointerWorldX).toBeCloseTo(after.x, 6);
    expect(game.pointerWorldY).toBeCloseTo(after.y, 6);
    expect(game.pointerWorldY - before.y).toBeCloseTo(48, 6);
    expect(game.pointerWorldX - before.x).toBeCloseTo(12, 6);
  });

  it("also refreshes world coordinates during a tick while the finger is held still", () => {
    const game = play(12);
    game.handlePointer(1, "down", 200, 280);
    game.syncSwipeWorldFromCamera();
    const y0 = game.pointerWorldY;
    const cam0 = game.cameraY;
    for (let i = 0; i < 30; i++) game.tick(1 / 60);
    // The miner usually falls, so the camera should have moved; the view point is unchanged.
    expect(game.pointers.get(1)?.viewY).toBe(280);
    if (Math.abs(game.cameraY - cam0) > 0.5) {
      expect(Math.abs(game.pointerWorldY - y0)).toBeGreaterThan(0.4);
    }
    expect(game.pointerWorldY).toBeCloseTo(280 + game.cameraY, 5);
  });
});

describe("multi-touch ownership", () => {
  it("keeps a swipe and a hold-to-dig button on separate pointer ids", () => {
    const game = play(13);
    const [left, forward] = layoutDigButtons(game.viewHeight, game.safeView);
    game.handlePointer(7, "down", 200, 260);
    game.handlePointer(8, "down", forward!.x + 10, forward!.y + 10);
    expect(game.pointers.get(7)?.role).toBe("swipe");
    expect(game.pointers.get(8)?.role).toBe("dig-forward");
    expect(game.heldForward).toBe(true);
    expect(game.pointerDown).toBe(true);

    // Moving the button finger off the button does not steal the swipe or drop the hold.
    game.handlePointer(8, "move", 10, 10);
    expect(game.pointers.get(8)?.role).toBe("dig-forward");
    expect(game.heldForward).toBe(true);

    game.handlePointer(7, "up", 200, 260);
    expect(game.pointers.get(7)).toBeUndefined();
    expect(game.pointerDown).toBe(false);
    expect(game.heldForward).toBe(true);

    game.handlePointer(8, "cancel", 10, 10);
    expect(game.heldForward).toBe(false);
    expect(game.pointers.size).toBe(0);
    void left;
  });

  it("lostpointercapture releases ownership", () => {
    const game = play(14);
    const [, , right] = layoutDigButtons(game.viewHeight, game.safeView);
    game.handlePointer(3, "down", right!.x + 8, right!.y + 8);
    expect(game.heldRight).toBe(true);
    game.handlePointer(3, "lost", right!.x + 8, right!.y + 8);
    expect(game.heldRight).toBe(false);
    expect(game.pointers.size).toBe(0);
  });

  it("does not let the player move, jump, or rotate the miner directly", () => {
    const game = play(15);
    const angle = game.miner.angle;
    const vx = game.miner.vx;
    game.handlePointer(1, "down", 200, 260);
    game.handlePointer(1, "move", 260, 200);
    expect(game.miner.angle).toBe(angle);
    expect(game.miner.vx).toBe(vx);
  });
});
