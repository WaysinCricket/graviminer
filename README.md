# GRAVIMINER

A portrait casual physics mining game. You only dig. The miner is a rigid body — gravity, friction, and the hole you just carved decide where it rolls next.

**Playable credit:** DavidHWaysin / WaysinCricket

Live site (current `main`): **https://WaysinCricket.github.io/graviminer/**

v0.4 is a visual / UI upgrade on top of v0.3. Work lives on the `v0.4-visual` branch and is meant to land via a PR onto `main`, leaving `main` as the rollback. See [REPORT-v0.4.md](REPORT-v0.4.md). v0.3 notes are in [REPORT-v0.3.md](REPORT-v0.3.md); v0.2 notes are in [REPORT-v0.2.md](REPORT-v0.2.md).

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

- **Swipe / mouse:** drag inside the lamp beam (the lit sector) to erase dirt. A reticle shows the dig point. If the camera moves while a finger is held still, the world point under that finger is updated so digging stays under the tip.
- **Hold-to-dig buttons:** three large buttons at the bottom — **左挖 / 前挖 / 右挖** — search from the miner body edge near-to-far in that facing-bound direction and carve a continuous tunnel. Hold; they are not a direct move / jump / rotate.
- You still cannot steer, jump, or rotate the miner directly. Dig under it, beside it, or — if it has rolled inverted — above it.
- Touching ore with the body scores points and restores energy. Digging does not collect ore.
- Energy is spent by digging. Dig rate is time-budgeted so 30 FPS and 60 FPS carve at the same speed. When energy hits zero you have a short grace window to roll onto ore; if you cannot, the run ends.
- **Pause** (top-right, enlarged for thumbs) or `Esc` / `P`. Switching to the background auto-pauses a run and does not catch up that time on return; you resume from the pause screen. `Enter` starts or restarts from the title and game-over screens. `R` restarts from pause or game over.

### Quality and extras

- **设置** on the title and pause screens holds 画质 (**省电 / 均衡 / 高清**), 音效, 震动, 性能 (profiler), and 碰撞 (debug contours). `1` / `2` / `3` also set quality. `F` toggles the profiler, `D` toggles collision debug.
- Quality caps the **world** canvas DPR; the UI pass stays sharper.
- Optional profiler HUD: presentation FPS (rAF intervals), present/CPU/physics/render/map-gen times, chunk count, contour rebuilds, world and UI DPR.
- Optional procedural SFX (bundled, no paid samples) and a separate vibration toggle.

High score, quality, profiler, SFX, haptics, and debug prefs are stored in `localStorage`.

## Architecture

The game core does not import DOM APIs. A thin `PlatformAdapter` (`src/platform/types.ts`, web implementation in `src/platform/web.ts`) supplies time, frames, storage, input, and CSS size. A later WeChat mini-game port can implement the same interface with `wx.createCanvas` / `wx.createOffscreenCanvas`, `wx.onTouch*`, `wx.getStorageSync`, and `wx.onShow` / `wx.onHide`. This repo does not yet ship a WeChat package.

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
- Optional procedural SFX may stay silent until the browser grants audio after a tap. There is still no WeChat mini-game package — only the expanded adapter hook.
- The title-screen preview is a carved hollow, not a full attract-mode demo.
- Phone-frame-rate numbers were not measured in this tree. Linux-box Chrome Canvas figures are in [REPORT-v0.4.md](REPORT-v0.4.md); they are not phone results.
- Terrain silhouettes are still cell-based at 4 world units; visual corner softening does not change collision.

## License

MIT © 2026 DavidHWaysin / WaysinCricket

`Polaris Productions` appears only as an in-game credit, not as a company product page.
