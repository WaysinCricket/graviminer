# GRAVIMINER v0.2 — Operation Clear Vision

**Branch:** `v0.2-mobile-qol` (local only; not pushed)  
**Base:** local `main` at `5fba33ffb5c5c3b2ff7c2c9593477bea58a985f1`  
**Public `main`:** `5636d104d96e3ab00b258eebf69e6caf2d8b89ea` (same files, divergent SHA). This branch must not be force-pushed over `main`.  
**Credit:** DavidHWaysin / WaysinCricket  
**Live site today (still the v0.1 `main` build):** https://WaysinCricket.github.io/graviminer/

This is an incremental upgrade of the existing playable loop. The player still only digs (swipe plus new hold-to-dig buttons). The miner is never steered, jumped, or rotated directly. There is no CDN, backend, tracker, paid service, or new runtime network request.

## What changed

### P0 performance

- Toggleable perf HUD: FPS, frame time, physics ms, render ms, map-gen ms, loaded chunk count, contour rebuilds (`F`, or PERF on the title/pause screens).
- `collide.ts` no longer rebuilds marching-squares contours on every contact iteration. A versioned `ContourCache` reuses a padded local window and invalidates when any overlapping chunk revision changes, including mutations on the far side of a chunk border.
- `TerrainWorld.syncWindow` is a no-op while the miner stays inside a sufficient, fully loaded window. Upcoming rows are prefetched a few chunks per frame. Numeric chunk keys replace string `Map` lookups.
- Surface-height noise is cached per column so a chunk does not recompute the same surface 32 times.
- The renderer walks `chunk.ores` instead of scanning every visible cell each frame. Terrain, crystals, and the miner sprite are cached offscreen surfaces; quality changes rebuild them, not every frame.
- Contact and segment objects are pooled on the hot path.
- Physics is still a fixed 120 Hz step. Catch-up is capped at 6 steps per frame (excess accumulator is clamped) so a hitch cannot spiral. Tunneling, slope roll, inversion, and tight-space tests still pass.
- The evicted-chunk set is capped (192 keys) so it cannot grow without bound.

### P0 mobile controls

- A held swipe stores **view** coordinates and recomputes world coordinates from the current camera every physics step, so a still finger does not dig a trailing point as the camera follows the miner.
- Three large hold-to-dig buttons — **左挖 / 前挖 / 右挖** — aim in the miner's local space. Swipe digging is unchanged.
- Pointer id ownership, `pointercancel`, `lostpointercapture`, and multi-touch (a swipe plus a button, or cancel/lost releasing only that id).
- Larger dig range/brush (90 / 13) and a time-based budget (`DIG_CELLS_PER_SECOND = 70`) so 30 Hz and 60 Hz carve at the same rate.
- Layout uses the visual viewport, safe-area insets, and a clamped portrait aspect so short/tall phones and browser chrome are less likely to hide the buttons or pause control.
- Dig reticle, button press highlight, invalid-dig hint, larger pause control. Backgrounding auto-pauses and does not catch up hidden time; resume is explicit.

### P1 visuals

- Physics `CELL` is still 4. Visual resolution is independent (`省电` 4 px/cell, `均衡` 8, `高清` 12) via reusable procedural atlases, not a stretched 1:1 chunk bitmap.
- Stronger soil / clay / rock / hard-rock color and edge outlines. Ores are distinct crystal shapes (copper shard, silver diamond, gold prism, hex crystal), not stacked glow blobs.
- Miner sprite is a cached high-res sheet with a helmet chevron and a larger lamp so facing is obvious.
- Quality presets on title/pause (`1`/`2`/`3`). UI is always drawn at the device pixel ratio cap (up to 2.5), even on 省电. No fullscreen blur, no per-frame texture generation, particle caps follow the preset.

### P1 engineering

- Platform adapter now also covers offscreen canvas creation, safe area, visibility, visual-viewport resize, and vibration. Texture/miner caches go through that factory (WeChat can later map `wx.createOffscreenCanvas` / `onShow` / `onHide`). No official WeChat mini-game is shipped this round.
- Optional procedural Web Audio blips and short `navigator.vibrate` pulses (free, original, local). Can be toggled off.

## Tests and build

On this development machine:

- `npm test` — **47 passed** (previous 33, plus input coordinates, multi-touch, pause/resume/visibility, contour invalidation, evicted-set cap, and frame-rate-independent digging). Existing physics, terrain, energy, and smoke cases still pass, including high-speed fall, slope roll, inversion, tight spaces, and long downward travel.
- `npm run build` — **passed** (`tsc --noEmit` + Vite). `dist/` JS is about 53 kB (was ~32 kB in v0.1); still self-contained, relative assets, no CDN.

## Performance (measured, not invented)

**Machine:** this Linux dev box, Node v24, headless harness (`vite-node`). Same seed `12345` and the same scenarios before and after the change. **No game canvas, no GPU present in the harness, and no real phone was available.** These numbers are CPU simulation times only. They are not FPS on a mid-range or low-end phone, and they must not be read as “the game now runs at 60 FPS on mobile.”

| Scene (seed 12345 unless noted) | v0.1 (before) | v0.2 (after) | Change |
| --- | ---: | ---: | --- |
| `startRun` + 8 s of `tick(1/60)`, no render | 317.5 ms | 84.3 ms | ~3.8× faster |
| `startRun` + 30 s of `tick(1/60)`, no render | 1145.1 ms | 90.3 ms | ~12.7× faster |
| `syncWindow` from y=200 to 20 000 | 390.8 ms | 311.4 ms | ~1.26× faster |
| Raw `generateCell` over 160×500 cells | 32.0 ms | 30.7 ms | slight |
| Fast fall onto a floor, 200 repeats × 80 steps | 3222.2 ms | 445.4 ms | ~7.2× faster |
| 1000× `syncWindow` at the same y | 24.2 ms | 20.4 ms | slight (early-out) |
| Contour rebuilds over 120 resting steps | (not counted; up to 5/step before) | **0** | cache holds |

The large 30 s win is mostly “miner has settled + contour cache + skipped window walks,” not a claim about fill-rate. The fast-fall win is the contour cache during many contact iterations.

**Not measured:** frame time or FPS on a real phone; render-path cost on a GPU; thermal throttling; Safari/Chrome mobile browser chrome in the wild. The 60 FPS / 30 FPS phone *targets* in the brief remain targets. To measure them, play a build from this branch on a device with the PERF HUD on, same seed, comparable depth.

## Leftover risk / known issues

- Dug terrain in evicted chunks is still regenerated from the seed if you return from very far away.
- The evicted-key set is bounded; `wasEvicted` is only guaranteed for recent evictions (enough for a normal climb-back, not for an infinite history).
- Prefetch may load up to two extra chunk rows beyond the old keep-window (still hard-capped).
- Very shallow slopes can still look slightly faceted; visuals are sharper, physics resolution is unchanged.
- Procedural SFX may be silent until the browser unlocks audio after a gesture.
- No WeChat package this round.
- Phone performance is unverified.

## How to land

Do not force-push `main`. Publish `v0.2-mobile-qol` from a WaysinCricket-authenticated session and open a PR into `main`. After merge, the existing GitHub Actions workflow will build and deploy Pages.
