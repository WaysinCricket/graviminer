# GRAVIMINER

A portrait casual physics mining game. You only dig. The miner is a rigid body — gravity, friction, and the hole you just carved decide where it rolls next.

**Playable credit:** DavidHWaysin / WaysinCricket

Live site (current `main`): **https://WaysinCricket.github.io/graviminer/**

v0.9 (mortal miner) is a local bug-fix branch on top of the published v0.8 `main`. It clips the wide center dig to the miner's forward half-plane, limits pose assist to one 2-second recovery attempt, and tightens softlock progress so spin, wobble, assist, and wasted digging cannot stall a settlement. ENERGY_MAX stays 200, with local debug stats for energy income, spend, run duration, and death reason. See [REPORT-v0.9.md](REPORT-v0.9.md). v0.8 notes are in [REPORT-v0.8.md](REPORT-v0.8.md). v0.7 notes are in [REPORT-v0.7.md](REPORT-v0.7.md). v0.6 notes are in [REPORT-v0.6.md](REPORT-v0.6.md); v0.5 notes are in [REPORT-v0.5.md](REPORT-v0.5.md); v0.4 notes are in [REPORT-v0.4.md](REPORT-v0.4.md); v0.3 notes are in [REPORT-v0.3.md](REPORT-v0.3.md); v0.2 notes are in [REPORT-v0.2.md](REPORT-v0.2.md).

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
- **Hold-to-dig buttons:** three large buttons at the bottom — **左挖 / 前挖 / 右挖** — search from the miner body edge near-to-far in that facing-bound direction and carve a continuous tunnel. **前挖** cuts a rounded channel wider than the miner; left and right stay narrower angled tunnels. You can hold one button and slide sideways to switch lanes with a single finger. All lanes and the swipe share one dig budget. They are not a direct move / jump / rotate.
- You still cannot steer, jump, or rotate the miner directly. Dig under it, beside it, or — if it has rolled inverted — above it. The wide center channel stays wide, but it is clipped to the miner's forward half-plane, so you cannot carve behind the body. If the miner comes to rest severely inverted on solid ground (not ice), one mild 2-second torque attempt may try to right it; there is no retry until it is upright again, the angle is never snapped, and the assist does not run during a roll, a blast, or a fall. If that attempt fails and the miner still cannot make a legal dig, the run settles as **TRAPPED**.
- Each run starts on a flat, wide, obstacle-free platform with the miner facing down and fully at rest, so you can dig immediately.
- Touching ore with the body scores points and restores energy. Digging does not collect ore.
- Energy is spent by digging. Dig rate is time-budgeted so 30 FPS and 60 FPS carve at the same speed. A run starts with a full 200 energy tank. When energy hits zero you have a 4 second grace window to roll onto ore; if you cannot, the run ends as **ENERGY_DEPLETED**.
- If the miner is confirmed stuck — still, supported, and unable to make a legal dig with any of the three buttons or a swipe (including leftover energy that cannot pay for a reachable cell) — a 3 second countdown ends the run as **TRAPPED**. In-place spin, slight back-and-forth motion, pose-assist recovery, and digging that does not actually move the miner or raise the score do not count as escape progress and cannot stall that settlement. After 8 seconds of attempts with no real progress, an in-run prompt offers to end the run. The pause menu also has **结束本局**, which settles as **ABANDONED**. Pause, backgrounding, free fall, a normal rest, and a miner who can still dig are not treated as a trap.
- **Pause** (top-right, enlarged for thumbs) or `Esc` / `P`. Switching to the background auto-pauses a run and does not catch up that time on return; you resume from the pause screen. `Enter` starts or restarts from the title and game-over screens. `R` restarts from pause or game over.
- **每日矿脉** on the title screen starts a run with a seed fixed to today's local calendar date, so the map repeats for everyone playing that day. Settlement records a local daily best in `localStorage` only (no server, no WeChat). The game-over card also shows depth, highest resonance, the biggest collapse or blast, and a ~3 second best-moment replay drawn from recorded miner pose and dig inputs — not a video.
- Adjacent same-type ore builds a resonance stack (up to 5). Higher layers score more and cheapen digging until a ~1.5 s gap or a dig into a different material. Occasional explosive ore lights a 2 s fuse, then carves a large circle and can launch the miner or chain nearby charges. Every 300–500 m a theme band appears, cycling ice, mud, honeycomb caves, magnet veins, bounce rock, brittle crystal, a thin hard-rock band with a guaranteed soft crack, and a capped sand slump, with a short blend at each edge. Scattered hot-rock clusters cost extra energy and hide denser ore, but never sit in a hard-rock band. Some darker, cracked rock can fall if you dig away its support, capped so only small pieces are simulated. Brittle layers can also drop a few tiny shards on a separate cap.
- The map is a cylinder: there are no bedrock side walls. Rolling off the left edge continues on the right (and vice versa). The camera follows across the seam.

### Quality and extras

- **设置** on the title and pause screens holds 画质 (**省电 / 均衡 / 高清**), 音效, 震动, 性能 (profiler), and 碰撞 (debug contours). `1` / `2` / `3` also set quality. `F` toggles the profiler, `D` toggles collision debug.
- Quality caps the **world** canvas DPR; the UI pass stays sharper.
- Optional profiler HUD: presentation FPS (rAF intervals), present/CPU/physics/render/map-gen times, chunk count, contour rebuilds, world and UI DPR. While the profiler is on, it also shows local run-economy debug stats (energy in/out, cap overflow, duration, death reason), and the same line is printed to the console when a run settles. Those counters are always recorded on `Game.runStats` / `Game.lastRunStats`; they are not a player-facing feature.
- Optional procedural SFX (bundled, no paid samples) and a separate vibration toggle.

High score, daily-vein local leaderboard, quality, profiler, SFX, haptics, and debug prefs are stored in `localStorage`.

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

Terrain is a fine 4-world-unit mask, not a grid of visible blocks and not one rigid body per pixel. Collision rebuilds a short iso-contour only around the miner. The map is infinite downward and cylindrical in X (five chunk columns wrap). Chunks far above or below the miner are evicted so memory stays bounded. Generation is deterministic per seed, so an evicted chunk can be rebuilt if you climb back.

Physics uses a fixed 120 Hz step, a speed cap, and several contact iterations so a fast fall does not tunnel through the mask. Inverted poses, tight corridors, and a buried-center escape are covered by the solver and by tests.

## GitHub Pages

`.github/workflows/deploy-pages.yml` runs tests, builds, and deploys `dist/` with official `actions/deploy-pages`. After the first push to `main`, in the GitHub repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Known issues

- Evicted chunks are regenerated from the seed, so holes you dug are lost if you return from very far away. The keep-window is several screens tall, so this is rare in a normal run.
- v0.8 generation is still deterministic per seed, but it is not the same map as v0.7: X noise is periodic so the wrap seam matches, and the new theme layers are in the depth schedule. A daily vein on a given calendar date will therefore not match a pre-v0.8 run.
- Sand slump is deliberately tiny and stays outside a safe radius around the miner. If a tunnel still feels like it is closing in, stop and wait — it will not bury the body disk.
- Stair-stepping is softened by marching squares, but very shallow slopes can still feel slightly faceted at 4px.
- Getting tightly wedged in a V-notch is damped and nudged; an extreme pinch can take a moment to settle.
- Optional procedural SFX may stay silent until the browser grants audio after a tap. There is still no WeChat mini-game package — only the expanded adapter hook.
- The title-screen preview is a carved hollow, not a full attract-mode demo.
- Phone-frame-rate numbers were not measured in this tree. Linux-box Chrome Canvas figures are in [REPORT-v0.4.md](REPORT-v0.4.md); they are not phone results.
- Terrain silhouettes are still cell-based at 4 world units; visual corner softening does not change collision.

## License

MIT © 2026 DavidHWaysin / WaysinCricket

`Polaris Productions` appears only as an in-game credit, not as a company product page.
