# GRAVIMINER v0.4 — Visual / UI upgrade

**Branch:** `v0.4-visual` (local only; not pushed)  
**Base:** local `v0.3-bedrock` at `1895af2`  
**Credit:** DavidHWaysin / WaysinCricket

This is an incremental visual reconstruction on top of v0.3. The physics engine, game rules, procedural terrain generation, digging and collision, platform adapter, and v0.3 performance architecture are unchanged. The player still only digs. The miner is never steered, jumped, or rotated directly. There is no CDN, backend, tracker, paid service, ad, or IAP. Runtime dependencies stay locally bundled. The WeChat-shaped platform adapter is unchanged in role and was not turned into an official mini-game package.

The live site was **not** updated in this pass. Phone FPS was **not** measured.

## Design tokens

One token file, `src/ui/tokens.ts`, is the source of truth for color, radius, spacing, type size, and motion duration. Screens and world visuals read from it instead of scattering hex values and 6px corners.

- **Color.** Low-saturation paper and ink for UI (`#F7F4EF` / `#2C2A28`), a terracotta primary (`#C45C3E`), a soft sky and cave, and calm stratum fills (sand, dusty clay, stone, slate, muted bedrock). Ore stays brighter and geometric so it can be read at a glance.
- **Radius.** 8 / 12 / 16 / 22 / 28, plus a pill radius for bars, toggles, and the primary CTA.
- **Space.** 4 / 8 / 12 / 16 / 24 / 32. Layout still uses the v0.3 safe-area content box and column/row system; those gaps now come from the same scale.
- **Type.** System UI stack (`system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI"`). Display 50, title 30, buttons 17–18, body 15, captions 13, HUD 13 with 10px labels, settlement stats 26. Trebuchet / steel-chrome typography is gone.
- **Motion.** Press 80 ms, fade 200 ms, collect grow 80 ms then shrink 140 ms, peak scale 1.28. No blur, no glass, no heavy gradients or drop shadows.

The language is original. It follows principles of modern, flat, generous-radius casual games without copying assets or trademarks.

## What changed visually

**Menus and HUD.** The title screen leads with the brand in the sky band (kicker, wordmark, Chinese line) and a single dominant 开始游戏 pill; 设置 is a quieter text button. Settings is a segmented 画质 control plus iOS-style rows with 开/关 switches. Pause and the existing game-over end state were restyled, not replaced. Game over is now a lightweight settlement: large 分数 / 深度 figures, a 新纪录 mark when earned, and 再来一次. The in-game HUD is a compact paper bar (energy capsule, depth, score) with a rounded pause control. Bottom dig controls are rounded icon buttons that still say 左挖 / 前挖 / 右挖. Safe-area layout, large touch targets, and same-button press-and-release from v0.3 stay.

**Terrain.** Strata are distinguished by soft flat color and a very large, quiet shade patch (16 cells), not dense 2px noise, cracks, or atlas grain. Exposed edges use a thin tint, and outward corners are visually rounded in the cache. Physics `CELL` size, marching-squares collision, and chunk generation were not changed to make slopes prettier.

**Miner.** The same circular physics body now uses a flat, geometric character: sand body, muted overalls, gold helmet, lamp, two-dot face. No radial gradients or heavy outlines.

**Ore motion.** Exposed crystals are brighter flat facets. On collect, the crystal scales up, shrinks, and pops over 220 ms, with a few shard particles. Dust from digging is unchanged in role. Particle caps from the quality preset still apply.

## What was deliberately left alone

- Physics, contact solver, debris cleanup, energy, scoring, and dig rules (near-to-far lanes, time budget, energy cost).
- Chunk load / evict, cache reuse, world vs UI DPR split, on-demand redraw of title / pause / settings, rAF FPS accounting.
- Platform adapter and WeChat compatibility: Canvas 2D only, no React/Vue or other large web UI framework.
- MIT license and credits (DavidHWaysin / WaysinCricket; Polaris Productions as an in-game credit only).

## Tests and build

- `npm test`: **11 files, 96 tests, all passed** (vitest 2.1.9). Existing layout overlap, same-button click, rAF FPS accounting, digging, debris, cache reuse, physics, terrain, and energy tests still pass. New coverage in `tests/visual.test.ts`: token scale, collect grow-then-shrink-to-zero, thumb-sized dig/start targets, title typography spacing, settlement score/depth slots. `collectOresAt` now also returns world positions for the pop animation; tests were updated, not weakened.
- `npm run build`: type-check + Vite production build succeeded (`dist/assets/index-GbpUf1tD.js`, 69.02 kB / 23.75 kB gzip).

## Measurements

**Measured on this Linux box, not a phone.** Google Chrome headless, local `vite preview` of the production `dist` build, viewport 390×844 CSS px, `--force-device-scale-factor=2` (reported DPR 2), quality **均衡** (world DPR 1.75, UI DPR 2), seed 21. Screenshots and raw JSON: `/workspace/graviminer-v0.4-screenshots/`.

| Window | Average FPS | 1% low FPS | P95 frame time | Max frame time |
| --- | --- | --- | --- | --- |
| Overall (~8 s idle + digging) | 59.88 | 49.70 | 16.70 ms | 33.40 ms |
| Idle play (~4 s) | 60.00 | 59.52 | 16.80 ms | — |
| Holding 前挖 (~4 s) | 59.76 | 44.78 | 16.70 ms | 33.40 ms |

JS heap (`performance.memory.usedJSHeapSize`, not GPU memory) in this final session went 3,098,062 → 2,715,909 (−382,153 bytes). That counter is noisy because of garbage collection; an earlier pass in this work session grew, this one shrank. It is not a claim that v0.4 uses less memory than v0.3.

v0.3 was **not** re-measured in this same Chrome session. The documented v0.3 box figures (from [REPORT-v0.3.md](REPORT-v0.3.md)) were: idle 60.00 FPS, 1% low 59.52, P95 16.70 ms; holding 前挖 59.51 FPS, 1% low 35.93, P95 16.70 ms, max 49.90 ms, heap +34,092 bytes. Against those numbers, this v0.4 pass does not show an obvious frame-rate regression. Small differences in 1% low and max frame time should not be read as a proven speedup.

### How to reproduce

```bash
npm run build
npx vite preview --host 127.0.0.1 --port 4174
npm install --no-save puppeteer-core   # dev-only; not a game runtime dependency
node scripts/bench-browser.mjs --url http://127.0.0.1:4174 --out /workspace/graviminer-v0.4-screenshots
```

Requires `/usr/bin/google-chrome` (or pass `--chrome`). The script is in `scripts/bench-browser.mjs`. Timed windows still have no screenshots inside them.

Screenshots in that folder: `01-title.png`, `02-settings.png`, `03-playing.png`, `04-digging.png`, `05-collect.png`, `06-debug-collision.png`, `07-paused.png`, `08-gameover.png`.

## Leftover issues

- Phone performance is still unknown. The figures above are from this Linux box's Chrome and must not be quoted as device-frame-rate results.
- Terrain silhouettes are still faceted at the 4-unit cell size. Visual corner softening is mild by design; collision was not changed.
- The title-screen 设置 control is a quiet ghost button and can be lower contrast over busy terrain.
- Title, pause, and settings still redraw on demand, so ore pulse and collect motion do not animate on those screens.
- The collect pop is short (220 ms) and easy to miss if you look away.
- Digging can still hitch on this box (max 33.40 ms in this timed window). Physics reliability was not relaxed to hide that.
- Swipe digging, generated V-notches, evicted-chunk regeneration, and the lack of a WeChat mini-game package are unchanged from v0.3.

## Staging and PR

Changed sources are staged at `/workspace/graviminer-v04-upload` (repo-relative paths, no `node_modules` or `dist`). The PR title and body are in `/workspace/graviminer-v0.4-pr-body.md`. The PR was not opened from this pass, and nothing was pushed.
