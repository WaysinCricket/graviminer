import { describe, expect, it } from "vitest";
import { CELL } from "../src/game/constants";
import { Motion, Radius, Space, Type, collectScaleAt, COLLECT_DURATION_S } from "../src/ui/tokens";
import { ParticleSystem } from "../src/render/particles";
import { Cell } from "../src/terrain/materials";
import { computeLayout, layoutScreen } from "../src/ui/layout";

describe("design tokens", () => {
  it("defines a complete token set for color, radius, space, type, and motion", () => {
    expect(Radius.lg).toBeGreaterThan(Radius.md);
    expect(Radius.md).toBeGreaterThan(Radius.sm);
    expect(Space.lg).toBe(16);
    expect(Space.md).toBe(12);
    expect(Type.display).toBeGreaterThan(Type.title);
    expect(Type.title).toBeGreaterThan(Type.body);
    expect(Motion.collectGrowMs).toBeLessThan(Motion.collectShrinkMs);
    expect(COLLECT_DURATION_S).toBeCloseTo(0.22, 5);
  });

  it("scales a collected crystal up, then shrinks it to a pop", () => {
    const midGrow = collectScaleAt((Motion.collectGrowMs / 1000) * 0.5);
    const peak = collectScaleAt(Motion.collectGrowMs / 1000);
    const midShrink = collectScaleAt((Motion.collectGrowMs + Motion.collectShrinkMs * 0.5) / 1000);
    const end = collectScaleAt(COLLECT_DURATION_S);
    expect(midGrow).toBeGreaterThan(1);
    expect(peak).toBeCloseTo(Motion.collectScalePeak, 5);
    expect(peak).toBeGreaterThan(midGrow);
    expect(midShrink).toBeLessThan(peak);
    expect(midShrink).toBeGreaterThan(0);
    expect(end).toBe(0);
  });
});

describe("collect motion", () => {
  it("spawns a short-lived crystal burst and a few shards, then clears them", () => {
    const parts = new ParticleSystem();
    parts.spawnCollect(10, 20, Cell.OreGold, 5);
    expect(parts.collects).toHaveLength(1);
    expect(parts.collects[0]!.x).toBe(10);
    expect(parts.collects[0]!.y).toBe(20);
    expect(parts.items.length).toBe(5);
    expect(parts.items.every((p) => p.shard)).toBe(true);

    parts.update(COLLECT_DURATION_S + 0.01);
    expect(parts.collects).toHaveLength(0);
    parts.clear();
    expect(parts.items).toHaveLength(0);
  });
});

describe("thumb-friendly layout", () => {
  it("keeps dig and primary actions large enough for one-thumb play", () => {
    const layout = computeLayout(390, 844);
    const play = layoutScreen("title", layout.viewHeight, layout.safeView);
    const start = play.buttons.find((b) => b.id === "play")!;
    expect(start.h).toBeGreaterThanOrEqual(52);
    expect(start.w).toBeGreaterThanOrEqual(200);

    const playing = layoutScreen("playing", layout.viewHeight, layout.safeView);
    const digs = playing.buttons.filter((b) => b.id.startsWith("dig-"));
    expect(digs).toHaveLength(3);
    for (const b of digs) {
      expect(b.h).toBeGreaterThanOrEqual(80);
      expect(b.w).toBeGreaterThanOrEqual(90);
    }
  });

  it("keeps the title kicker above the wordmark", () => {
    const layout = computeLayout(390, 844);
    const screen = layoutScreen("title", layout.viewHeight, layout.safeView);
    expect(screen.tagline).toBeTruthy();
    expect(screen.title).toBeTruthy();
    expect(screen.subtitle).toBeTruthy();
    expect(screen.title!.y - screen.tagline!.y).toBeGreaterThan(44);
    expect(screen.subtitle!.y - screen.title!.y).toBeGreaterThan(24);
  });

  it("places settlement score and depth as distinct slots", () => {
    const layout = computeLayout(390, 844);
    const screen = layoutScreen("gameover", layout.viewHeight, layout.safeView);
    expect(screen.score).toBeTruthy();
    expect(screen.depth).toBeTruthy();
    expect(screen.score!.x).not.toBe(screen.depth!.x);
    expect(Math.abs(screen.score!.x - screen.depth!.x)).toBeGreaterThan(40);
    expect(CELL).toBe(4);
  });
});
