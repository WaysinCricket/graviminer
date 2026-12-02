import { Game } from "./game/Game";
import { webPlatform } from "./platform/web";
import {
  computeLayout,
  cssToView,
  hitButton,
  layoutButtons,
  renderGame,
  viewToWorld,
} from "./render/Renderer";

const canvas = document.getElementById("game") as HTMLCanvasElement;
if (!canvas) {
  throw new Error("GRAVIMINER: #game canvas missing");
}

const platform = webPlatform;
const game = new Game(platform);
const ctx = canvas.getContext("2d");
if (!ctx) {
  throw new Error("GRAVIMINER: Canvas 2D is not available");
}

let layout = computeLayout(1, 1);
let hoverId: string | null = null;
let pendingButton: string | null = null;
let running = true;
let last = platform.now();
let frame = 0;

function resize(): void {
  const css = platform.getCssSize(canvas);
  game.pixelRatio = platform.getPixelRatio();
  canvas.width = Math.max(1, Math.floor(css.width * game.pixelRatio));
  canvas.height = Math.max(1, Math.floor(css.height * game.pixelRatio));
  layout = computeLayout(css.width, css.height);
}

resize();
window.addEventListener("resize", resize);

function handleAction(id: string): void {
  if (id === "play" || id === "again" || id === "restart") {
    game.startRun();
    return;
  }
  if (id === "pause") {
    game.pause();
    return;
  }
  if (id === "resume") {
    game.resume();
  }
}

platform.attachInput(canvas, (sample) => {
  const view = cssToView(layout, sample.x, sample.y);
  if (sample.kind === "move" && view) {
    const btn = hitButton(layoutButtons(game.phase), view.x, view.y);
    hoverId = btn?.id ?? null;
    game.setPointerView(view.x, view.y);
    if (game.pointerDown && game.phase === "playing" && !pendingButton) {
      const world = viewToWorld(game, view.x, view.y);
      game.setPointerWorld(world.x, world.y, true);
    }
    return;
  }

  if (sample.kind === "down") {
    if (!view) return;
    const btn = hitButton(layoutButtons(game.phase), view.x, view.y);
    if (btn) {
      pendingButton = btn.id;
      hoverId = btn.id;
      return;
    }
    if (game.phase === "playing") {
      const world = viewToWorld(game, view.x, view.y);
      game.setPointerWorld(world.x, world.y, true);
    }
    return;
  }

  if (sample.kind === "up" || sample.kind === "cancel") {
    if (pendingButton && view) {
      const btn = hitButton(layoutButtons(game.phase), view.x, view.y);
      if (btn && btn.id === pendingButton) handleAction(btn.id);
    }
    pendingButton = null;
    game.setPointerWorld(game.pointerWorldX, game.pointerWorldY, false);
  }
});

window.addEventListener("keydown", (e) => {
  if (e.code === "Escape" || e.code === "KeyP") {
    e.preventDefault();
    game.togglePause();
  } else if (e.code === "Enter" && (game.phase === "title" || game.phase === "gameover")) {
    game.startRun();
  } else if (e.code === "KeyR" && (game.phase === "paused" || game.phase === "gameover")) {
    game.startRun();
  }
});

function loop(now: number): void {
  if (!running) return;
  frame = platform.requestFrame(loop);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  game.tick(dt);
  renderGame(ctx!, game, layout, hoverId, game.highScore);
}

last = platform.now();
frame = platform.requestFrame(loop);

window.addEventListener("pagehide", () => {
  running = false;
  platform.cancelFrame(frame);
});
