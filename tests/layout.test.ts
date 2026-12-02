import { describe, expect, it } from "vitest";
import type { Phase } from "../src/game/GameState";
import { Game } from "../src/game/Game";
import { makeTestPlatform } from "../src/platform/testPlatform";
import {
  allInteractiveButtons,
  buttonInsideView,
  buttonsOverlap,
  computeLayout,
  layoutScreen,
  type LayoutFlags,
} from "../src/ui/layout";

const phases: Phase[] = ["title", "playing", "paused", "gameover", "settings"];

const flags: LayoutFlags = {
  quality: "med",
  sfxOn: true,
  hapticsOn: true,
  showPerf: false,
  debugCollision: false,
};

const viewports = [
  { w: 390, h: 844, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { w: 390, h: 640, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { w: 360, h: 780, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { w: 430, h: 932, safe: { top: 47, right: 0, bottom: 34, left: 0 } },
  { w: 390, h: 844, safe: { top: 54, right: 16, bottom: 34, left: 16 } },
  { w: 320, h: 568, safe: { top: 24, right: 0, bottom: 20, left: 0 } },
];

describe("menu layout overlap", () => {
  for (const vp of viewports) {
    const layout = computeLayout(vp.w, vp.h, vp.safe);
    for (const phase of phases) {
      it(`has no overlapping buttons on ${vp.w}x${vp.h} inset ${vp.safe.top}/${vp.safe.bottom} (${phase})`, () => {
        const buttons = allInteractiveButtons(phase, layout.viewHeight, layout.safeView, "med", flags);
        expect(buttons.length).toBeGreaterThan(0);
        for (const b of buttons) {
          expect(buttonInsideView(b, layout.viewHeight)).toBe(true);
          expect(b.w).toBeGreaterThan(8);
          expect(b.h).toBeGreaterThan(8);
        }
        for (let i = 0; i < buttons.length; i++) {
          for (let j = i + 1; j < buttons.length; j++) {
            expect(buttonsOverlap(buttons[i]!, buttons[j]!), `${buttons[i]!.id} overlaps ${buttons[j]!.id}`).toBe(
              false,
            );
          }
        }
      });
    }
  }

  it("offers an end-run action on the pause menu", () => {
    const layout = computeLayout(390, 844);
    const ids = layoutScreen("paused", layout.viewHeight, layout.safeView, flags).buttons.map((b) => b.id);
    expect(ids).toContain("resume");
    expect(ids).toContain("restart");
    expect(ids).toContain("abandon");
    expect(ids).toContain("settings");
  });

  it("keeps the title menu to start, daily vein, high score, and settings", () => {
    const layout = computeLayout(390, 844);
    const screen = layoutScreen("title", layout.viewHeight, layout.safeView, flags);
    const ids = screen.buttons.map((b) => b.id).sort();
    expect(ids.sort()).toEqual(["daily", "play", "settings"].sort());
    expect(screen.highScore).toBeTruthy();
    expect(screen.title).toBeTruthy();
  });

  it("moves quality, sfx, haptics, and profiler into settings", () => {
    const layout = computeLayout(390, 844);
    const ids = layoutScreen("settings", layout.viewHeight, layout.safeView, flags).buttons.map((b) => b.id);
    expect(ids).toContain("quality-low");
    expect(ids).toContain("quality-med");
    expect(ids).toContain("quality-high");
    expect(ids).toContain("sfx-toggle");
    expect(ids).toContain("haptics-toggle");
    expect(ids).toContain("perf-toggle");
    expect(ids).toContain("settings-back");
    const titleIds = layoutScreen("title", layout.viewHeight, layout.safeView, flags).buttons.map((b) => b.id);
    expect(titleIds).not.toContain("quality-low");
    expect(titleIds).not.toContain("sfx-toggle");
    expect(titleIds).not.toContain("perf-toggle");
  });
});

describe("UI press and release", () => {
  it("triggers an action only when press and release land on the same button", () => {
    const game = new Game(makeTestPlatform(), 1);
    expect(game.phase).toBe("title");
    const buttons = game.interactiveButtons();
    const play = buttons.find((b) => b.id === "play")!;
    const settings = buttons.find((b) => b.id === "settings")!;
    game.handlePointer(1, "down", play.x + 10, play.y + 10);
    const missed = game.handlePointer(1, "up", settings.x + 10, settings.y + 10);
    expect(missed?.uiClick).toBeUndefined();
    expect(game.phase).toBe("title");

    game.handlePointer(2, "down", play.x + 10, play.y + 10);
    const hit = game.handlePointer(2, "up", play.x + 12, play.y + 12);
    expect(hit?.uiClick).toBe("play");
  });
});
