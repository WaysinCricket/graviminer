import { Game } from "./game/Game";
import { QUALITY_PRESETS } from "./game/quality";
import { nowMs } from "./game/perf";
import type { OffscreenSurface } from "./platform/types";
import { webPlatform } from "./platform/web";
import { bindRenderPlatform } from "./render/context";
import { renderUi, renderWorld } from "./render/Renderer";
import { computeLayout, cssToView, hitButton, type ViewLayout } from "./ui/layout";

const canvas = document.getElementById("game") as HTMLCanvasElement;
if (!canvas) {
  throw new Error("GRAVIMINER: #game canvas missing");
}

const platform = webPlatform;
bindRenderPlatform(platform);
const game = new Game(platform);
const ctx = canvas.getContext("2d");
if (!ctx) {
  throw new Error("GRAVIMINER: Canvas 2D is not available");
}

let layout: ViewLayout = computeLayout(1, 1);
let hoverId: string | null = null;
let lastPresent = 0;
let frame = 0;

let worldSurf: OffscreenSurface | null = null;
let worldW = 0;
let worldH = 0;

function ensureWorldSurface(cssW: number, cssH: number, dpr: number): OffscreenSurface | null {
  const w = Math.max(1, Math.floor(cssW * dpr));
  const h = Math.max(1, Math.floor(cssH * dpr));
  if (worldSurf && worldW === w && worldH === h) return worldSurf;
  worldSurf = platform.createOffscreen(w, h);
  worldW = w;
  worldH = h;
  game.requestWorldRedraw();
  return worldSurf;
}

function resize(): void {
  const css = platform.getCssSize(canvas);
  const safe = platform.getSafeArea();
  const device = platform.getPixelRatio();
  const preset = QUALITY_PRESETS[game.quality];
  // Quality preset actually caps the world pass. UI stays sharper.
  game.pixelRatio = Math.min(device, preset.dprCap);
  game.uiPixelRatio = Math.min(device, 2.5);
  canvas.width = Math.max(1, Math.floor(css.width * game.uiPixelRatio));
  canvas.height = Math.max(1, Math.floor(css.height * game.uiPixelRatio));
  layout = computeLayout(css.width, css.height, safe);
  game.setLayout(layout);
  ensureWorldSurface(css.width, css.height, game.pixelRatio);
}

resize();
platform.onResize(resize);

platform.attachInput(canvas, (sample) => {
  const view = cssToView(layout, sample.x, sample.y);
  if (sample.kind === "move") {
    const btn = hitButton(game.interactiveButtons(), view.x, view.y);
    const next = btn?.id ?? null;
    if (next !== hoverId) {
      hoverId = next;
      game.requestUiRedraw();
    }
  }
  const result = game.handlePointer(sample.id, sample.kind, view.x, view.y);
  if (result?.uiClick) {
    game.applyUiAction(result.uiClick);
    if (
      result.uiClick.startsWith("quality") ||
      result.uiClick === "play" ||
      result.uiClick === "daily" ||
      result.uiClick === "again" ||
      result.uiClick === "restart"
    ) {
      resize();
    }
  }
});

platform.onVisibility((visible) => {
  game.handleVisibility(visible);
  lastPresent = platform.now();
  game.requestWorldRedraw();
});

window.addEventListener("keydown", (e) => {
  if (e.code === "Escape") {
    e.preventDefault();
    if (game.phase === "settings") game.closeSettings();
    else game.togglePause();
    game.requestWorldRedraw();
  } else if (e.code === "KeyP") {
    e.preventDefault();
    game.togglePause();
    game.requestWorldRedraw();
  } else if (e.code === "Enter" && (game.phase === "title" || game.phase === "gameover")) {
    game.startRun();
    resize();
  } else if (e.code === "KeyR" && (game.phase === "paused" || game.phase === "gameover" || game.phase === "settings")) {
    game.startRun();
    resize();
  } else if (e.code === "KeyF") {
    e.preventDefault();
    game.togglePerf();
  } else if (e.code === "KeyD") {
    e.preventDefault();
    game.toggleDebug();
  } else if (e.code === "Digit1") {
    game.setQuality("low");
    resize();
  } else if (e.code === "Digit2") {
    game.setQuality("med");
    resize();
  } else if (e.code === "Digit3") {
    game.setQuality("high");
    resize();
  }
});

function compositeAndDrawUi(): void {
  ctx!.setTransform(1, 0, 0, 1, 0, 0);
  ctx!.clearRect(0, 0, canvas.width, canvas.height);
  ctx!.fillStyle = "#E8E4DC";
  ctx!.fillRect(0, 0, canvas.width, canvas.height);
  if (worldSurf) {
    ctx!.imageSmoothingEnabled = true;
    ctx!.imageSmoothingQuality = "medium";
    ctx!.drawImage(worldSurf.canvas as CanvasImageSource, 0, 0, canvas.width, canvas.height);
  }
  renderUi(ctx!, game, layout, hoverId, game.highScore, game.uiPixelRatio, { clear: false });
}

function loop(now: number): void {
  frame = platform.requestFrame(loop);
  const presentMs = lastPresent > 0 ? Math.max(0, now - lastPresent) : 0;
  lastPresent = now;
  const dt = Math.min(0.1, Math.max(0, presentMs / 1000));

  const cpu0 = nowMs();
  game.tick(dt);

  const staticScreen = game.isStaticScreen();
  const needWorld = !staticScreen || game.worldDirty;
  const needUi = !staticScreen || game.uiDirty || game.worldDirty;

  let renderMs = 0;
  if (needWorld || needUi) {
    const r0 = nowMs();
    if (needWorld) {
      const css = { width: layout.cssW, height: layout.cssH };
      const surf = ensureWorldSurface(css.width, css.height, game.pixelRatio);
      if (surf) {
        renderWorld(surf.ctx as CanvasRenderingContext2D, game, layout, game.pixelRatio);
        game.worldDirty = false;
      }
    }
    if (needUi) {
      compositeAndDrawUi();
      game.uiDirty = false;
    }
    renderMs = nowMs() - r0;
  }

  const cpuMs = nowMs() - cpu0;
  game.perf.recordFrame(
    presentMs,
    game._lastPhysicsMs,
    renderMs,
    game.world.loadedCount(),
    game._lastRebuilds,
    cpuMs,
  );
}

lastPresent = 0;
frame = platform.requestFrame(loop);
void frame;

// Expose a tiny bench hook for the local Chromium measurement script.
declare global {
  interface Window {
    __GRAVIMINER_BENCH__?: {
      game: Game;
      start: (seed?: number) => void;
      hold: (lane: "left" | "forward" | "right") => void;
      release: () => void;
      snapshot: () => {
        fps: number;
        frameMs: number;
        cpuMs: number;
        physicsMs: number;
        renderMs: number;
        phase: string;
        quality: string;
        worldDpr: number;
        uiDpr: number;
      };
    };
  }
}

window.__GRAVIMINER_BENCH__ = {
  game,
  start(seed?: number) {
    game.startRun(seed ?? 21);
    resize();
  },
  hold(lane) {
    const buttons = game.interactiveButtons();
    const id = lane === "left" ? "dig-left" : lane === "right" ? "dig-right" : "dig-forward";
    const b = buttons.find((x) => x.id === id);
    if (!b) return;
    game.handlePointer(99, "down", b.x + b.w / 2, b.y + b.h / 2);
  },
  release() {
    game.handlePointer(99, "up", 0, 0);
  },
  snapshot() {
    return {
      fps: game.perf.fps,
      frameMs: game.perf.frameMs,
      cpuMs: game.perf.cpuMs,
      physicsMs: game.perf.physicsMs,
      renderMs: game.perf.renderMs,
      phase: game.phase,
      quality: game.quality,
      worldDpr: game.pixelRatio,
      uiDpr: game.uiPixelRatio,
    };
  },
};
