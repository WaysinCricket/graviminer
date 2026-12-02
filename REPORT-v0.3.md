# GRAVIMINER v0.3 — Operation Bedrock

**Branch:** `v0.3-bedrock` (local only; not pushed)  
**Base:** local `v0.2-mobile-qol` at `7c4949b`  
**Credit:** DavidHWaysin / WaysinCricket  

This is an incremental playability pass on v0.2. The player still only digs. The miner is never steered, jumped, or rotated directly. There is no CDN, backend, tracker, paid service, or new runtime network request. The WeChat-shaped platform adapter is unchanged in role and was not turned into an official mini-game package.

The live site was **not** updated in this pass. Phone FPS was **not** measured.

## User complaints and what changed

### 1. FPS still very low

- `PerfStats` now accounts FPS from **presentation / rAF intervals**, not from CPU work time. A 4 ms CPU frame presented every 33 ms reports ~30 FPS, not ~250.
- Chunk texture caches **reuse** the existing canvas. Dirty cells update a padded rectangle instead of allocating a new Canvas on every carve.
- World rendering and UI rendering are split. The quality preset (`省电` 1.25 / `均衡` 1.75 / `高清` 2.5) actually caps **world** device-pixel ratio. The UI pass can stay sharper (capped at 2.5).
- Unexposed ore is baked into the terrain cache. Only exposed gems are drawn as live sprites.
- The world pass uses `peekChunk` / `peekCell` only, so painting never generates a new chunk.
- Title, pause, and settings screens redraw on demand (input, hover, resize, or a setting change), not every vsync.

**Measured numbers (this Linux box, not a phone).** Google Chrome headless, local `vite preview` of the production `dist` build, viewport 390×844 CSS px, `--force-device-scale-factor=2` (reported DPR 2), quality **均衡** (world DPR 1.75, UI DPR 2), seed 21. Screenshots and raw JSON: `/workspace/graviminer-v0.3-screenshots/`.

| Window | Average FPS | 1% low FPS | P95 frame time | Max frame time |
| --- | --- | --- | --- | --- |
| Overall (~8 s idle + digging) | 59.75 | 42.70 | 16.70 ms | 49.90 ms |
| Idle play (~4 s) | 60.00 | 59.52 | 16.70 ms | — |
| Holding 前挖 (~4 s) | 59.51 | 35.93 | 16.70 ms | 49.90 ms |

JS heap (`performance.memory.usedJSHeapSize`, not GPU memory) grew by 34,092 bytes over that session (2,971,634 → 3,005,726). These figures are **not** a before/after against v0.2; v0.2 was not re-measured in this same Chrome session.

A first bench pass that took screenshots *during* the digging window reported a 166.70 ms frame; that hitch is attributed to the capture itself and was excluded from the numbers above by re-running with no screenshots inside the timed windows.

### 2. Main-menu buttons overlap

The menu now goes through one layout system (`src/ui/layout.ts`): a safe-area content box, then columns and rows with shared gaps. There are no per-control magic Y coordinates like `viewHeight * 0.48 + 140`.

The title screen only has the title cluster, **开始游戏**, a high-score slot, and **设置**. Quality, SFX, vibration, profiler, and collision debug live on the settings screen. Automated tests walk six viewports (including short 320×568 and large safe-area insets) across every phase and fail if any two buttons overlap or leave the view.

A UI action fires only when press and release land on the **same** button.

### 3. Dig buttons punch holes at a distance

`localDigTarget` (a fixed mid-range aim point) is gone. Holding 左挖 / 前挖 / 右挖 searches from the body edge, near to far, in a facing-bound lane. Only cells 4-connected to the open space around the miner are carved, so the stroke cannot skip ahead and punch a mid-air hole. Supporting soil (near the body, especially below it) is preferred, and the button tunnel radius is wide enough for the miner to fall through.

Energy cost and the time-based dig budget remain. Idle budget is capped at 3 cells so releasing and re-holding cannot dump a half-second burst. Left and right lanes start from opposite shoulders and use distinct facing offsets; a unit test checks that their erased centroids land on opposite sides.

Swipe-to-dig in the lamp beam is unchanged in role (still a point brush in the sector).

### 4. Miner sometimes floats

- Debug mode (设置 → 碰撞, or `D`) draws the real marching-squares contours, the miner collision circle, contact points, and normals. The overlay uses the contour already built by physics; it does not generate chunks at render time.
- After a carve, a local 4-connected flood fill turns small isolated dirt/rock islands (≤ 8 cells, search cap 20) into empty cells and dust particles. The fill aborts if it touches bedrock or grows past the cap, so intact strata are not deleted.
- Exposed ore is a non-blocking collectible: it still requires body contact to award score and energy, but it is no longer a wall the miner can perch on. Buried ore stays baked into the solid terrain until air touches it.
- Mutating a cell on a chunk border now dirties the **neighbor's visual cache** as well as bumping its collision revision, so edge highlights and contours stay consistent.

### 5. GUI feels bad

Industrial language: flat charcoal panels, thin steel/amber strokes, 6px corners, almost no decorative gradients or sky noise. In-game HUD is a compact top bar (能量 / 深度 / 分数 + pause). Dig buttons are large and sit in the bottom safe area. Interactive labels are Chinese (`开始游戏`, `设置`, `左挖`, `能量`, …); the title mark stays GRAVIMINER.

## Tests and build

- `npm test`: **10 files, 90 tests, all passed** (vitest 2.1.9). New coverage: close-range digging (no default mid-air hole), left vs right distinctness, idle budget cap, debris / bedrock safety, exposed-ore collision, canvas reuse on dirty updates, render does not generate chunks, border visual dirty, menu overlap across aspect ratios and insets, same-button click, rAF-based FPS accounting. Existing physics, terrain, energy, input, and smoke tests still pass.
- `npm run build`: type-check + Vite production build succeeded (`dist/assets/index-ByvYd-oi.js`, 65.49 kB / 22.43 kB gzip).

## How to reproduce the browser bench

```bash
npm run build
npx vite preview --host 127.0.0.1 --port 4173
npm install --no-save puppeteer-core   # dev-only; not a game runtime dependency
node scripts/bench-browser.mjs --url http://127.0.0.1:4173 --out /workspace/graviminer-v0.3-screenshots
```

Requires `/usr/bin/google-chrome` (or pass `--chrome`). The script is in `scripts/bench-browser.mjs`.

## Leftover issues

- Phone performance is still unknown. The ~60 FPS figures above are from this Linux box's Chrome, with a 390×844 CSS viewport and a forced scale factor of 2. They must not be quoted as device-frame-rate results.
- While digging, this box still saw occasional longer frames (1% low 35.93 FPS, max 49.90 ms in the timed window). Physics reliability was not relaxed to hide that.
- Swipe digging still uses the smaller point brush, so a fingertip swipe can carve a tighter hole than a hold-to-dig button.
- Naturally narrow generated caves and V-notches can still pinch the miner; leftover crumbs of a size above the debris cap still collide.
- Evicted chunks still regenerate from the seed, so very old holes are lost if you return from far away (unchanged).
- Procedural SFX may stay silent until the browser unlocks audio after a tap. There is still no WeChat mini-game package.
- Title and pause are static (no ore-pulse animation) by design, so they can be redrawn on demand only.

## Staging and PR

Changed sources are staged at `/workspace/graviminer-v03-upload` (repo-relative paths, no `node_modules` or `dist`). The PR title and body are in `/workspace/graviminer-v0.3-pr-body.md`. The PR was not opened from this pass.
