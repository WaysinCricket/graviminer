# GRAVIMINER

A portrait casual physics mining game. You only dig. The miner is a rigid body — gravity, friction, and the hole you just carved decide where it rolls next.

**Playable credit:** DavidHWaysin / WaysinCricket

The expected GitHub Pages address after a push to [`WaysinCricket/graviminer`](https://github.com/WaysinCricket/graviminer) and Pages being enabled (source: GitHub Actions) is:

**https://WaysinCricket.github.io/graviminer/**

That URL is not live until the repository is pushed and Pages is turned on. This tree is ready to push to `main`; it does not enable Pages settings for you.

---

中文简介：这是一款竖屏休闲物理挖矿游戏。玩家只能挖掘，不能直接移动矿工。矿工是受重力、摩擦和碰撞影响的刚体，挖掘扇区跟着身体朝向转。用地形变化间接让它下落、滑动和翻滚。

## How to run

Requires Node.js 20+ (18 should work).

```bash
npm install
npm test
npm run dev
```

Then open the URL Vite prints (usually `http://localhost:5173/`). The game is a single canvas page, portrait-first; on a wide screen it letterboxes.

```bash
npm run build
npm run preview
```

`npm run build` type-checks and writes a static site into `dist/`. All runtime code is bundled locally. There is no CDN, backend, or network request while the game runs.

### Controls

- **Touch / mouse:** swipe or hold inside the lamp beam (the lit sector) to erase dirt.
- The miner cannot be steered, jumped, or rotated directly. Dig under it, beside it, or — if it has rolled inverted — above it.
- Touching ore with the body scores points and restores energy. Digging does not collect ore.
- Energy is spent by digging. When it hits zero you have a short grace window to roll onto ore; if you cannot, the run ends.
- **Pause** button, or `Esc` / `P` on a keyboard. `Enter` starts or restarts from the title and game-over screens.

High score is stored in `localStorage` under `graviminer-highscore`.

## Architecture

The game core does not import DOM APIs. A thin `PlatformAdapter` (`src/platform/types.ts`, web implementation in `src/platform/web.ts`) supplies time, frames, storage, input, and CSS size. A later WeChat mini-game port can implement the same interface with `wx.createCanvas`, `wx.onTouch*`, and `wx.getStorageSync`.

| Area | Role |
| --- | --- |
| `src/game` | Loop, camera, run lifecycle, fixed timestep |
| `src/physics` | One rigid miner body; local marching-squares contours from the terrain mask; contact solver |
| `src/terrain` | Seeded strata / caves / veins, chunk load & recycle |
| `src/mining` | Energy, scoring, facing-bound dig sector |
| `src/render` | Canvas 2D: chunk caches, miner, particles, HUD / screens |
| `src/platform` | Web adapter (WeChat-shaped interface) |
| `tests` | Physics, terrain generation, energy |

Terrain is a fine 4-world-unit mask, not a grid of visible blocks and not one rigid body per pixel. Collision rebuilds a short iso-contour only around the miner. The map is infinite downward; chunks far above or below the miner are evicted so memory stays bounded. Generation is deterministic per seed, so an evicted chunk can be rebuilt if you climb back.

Physics uses a fixed 120 Hz step, a speed cap, and several contact iterations so a fast fall does not tunnel through the mask. Inverted poses, tight corridors, and a buried-center escape are covered by the solver and by tests.

## GitHub Pages

`.github/workflows/deploy-pages.yml` runs tests, builds, and deploys `dist/` with official `actions/deploy-pages`. After the first push to `main`, in the GitHub repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Known issues

- Evicted chunks are regenerated from the seed, so holes you dug are lost if you return from very far away. The keep-window is several screens tall, so this is rare in a normal run.
- Stair-stepping is softened by marching squares, but very shallow slopes can still feel slightly faceted at 4px.
- Getting tightly wedged in a V-notch is damped and nudged; an extreme pinch can take a moment to settle.
- There is no audio, and no WeChat build yet — only the adapter hook.
- The title-screen preview is a carved hollow, not a full attract-mode demo.

## License

MIT © 2026 DavidHWaysin / WaysinCricket

`Polaris Productions` appears only as an in-game credit, not as a company product page.
