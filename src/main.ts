import { Game } from "./game/Game";
import { QUALITY_PRESETS } from "./game/quality";
import { webPlatform } from "./platform/web";
import { bindRenderPlatform } from "./render/context";
import { renderGame } from "./render/Renderer";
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
let last = platform.now();
let frame = 0;

function resize(): void {
  const css = platform.getCssSize(canvas);
  const safe = platform.getSafeArea();
  const device = platform.getPixelRatio();
  const preset = QUALITY_PRESETS[game.quality];
  game.pixelRatio = Math.min(device, preset.dprCap);
  // Canvas and UI stay device-sharp even on 省电; world textures use the preset.
  game.uiPixelRatio = Math.min(device, 2.5);
  canvas.width = Math.max(1, Math.floor(css.width * game.uiPixelRatio));
  canvas.height = Math.max(1, Math.floor(css.height * game.uiPixelRatio));
  layout = computeLayout(css.width, css.height, safe);
  game.setLayout(layout);
}

resize();
platform.onResize(resize);

platform.attachInput(canvas, (sample) => {
  const view = cssToView(layout, sample.x, sample.y);
  if (sample.kind === "move") {
    const btn = hitButton(game.interactiveButtons(), view.x, view.y);
    hoverId = btn?.id ?? null;
  }
  const result = game.handlePointer(sample.id, sample.kind, view.x, view.y);
  if (result?.uiClick) {
    game.applyUiAction(result.uiClick);
    if (result.uiClick.startsWith("quality") || result.uiClick === "play" || result.uiClick === "again") {
      resize();
    }
  }
});

platform.onVisibility((visible) => {
  game.handleVisibility(visible);
  last = platform.now();
});

window.addEventListener("keydown", (e) => {
  if (e.code === "Escape" || e.code === "KeyP") {
    e.preventDefault();
    game.togglePause();
  } else if (e.code === "Enter" && (game.phase === "title" || game.phase === "gameover")) {
    game.startRun();
  } else if (e.code === "KeyR" && (game.phase === "paused" || game.phase === "gameover")) {
    game.startRun();
  } else if (e.code === "KeyF") {
    e.preventDefault();
    game.togglePerf();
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

function loop(now: number): void {
  frame = platform.requestFrame(loop);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  const frameStart = platform.now();
  game.tick(dt);
  const renderStart = platform.now();
  renderGame(ctx!, game, layout, hoverId, game.highScore);
  const renderMs = platform.now() - renderStart;
  const frameMs = platform.now() - frameStart;
  game.perf.recordFrame(
    frameMs,
    game._lastPhysicsMs,
    renderMs,
    game.world.loadedCount(),
    game._lastRebuilds,
  );
}

last = platform.now();
frame = platform.requestFrame(loop);
void frame;
