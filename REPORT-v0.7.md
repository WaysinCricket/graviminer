# GRAVIMINER v0.7 — Operation Smooth Descent

**Branch:** `v0.7-smooth-descent` (local only; not pushed)  
**Base:** `origin/main` at `8370c781ade39b5da37236a21e4360309e4c04d0` (merge of PR #4, tree `3e66467348349b716dfeb529f9f6589958e1a44c`, identical to the v0.6 trees)  
**Credit:** DavidHWaysin / WaysinCricket

This is a small gameplay-feel increment on the current main (v0.6). Resonance, explosive ore, ice/mud bands, loose rocks, daily vein, settlement replay, the modern minimal UI, 120 Hz physics, and the “player only digs” rule are unchanged in role. The miner is never steered, jumped, or rotated by a direct control. There is no CDN, backend, tracker, paid service, ad, or IAP. Runtime dependencies stay locally bundled. Art was not refactored.

The live site was **not** updated in this pass. Nothing was pushed, no GitHub PR was opened, and GitHub Pages was not deployed. Phone FPS was **not** measured.

The working tree on `v0.6-gameplay-from-main` was clean, so this branch was created from `origin/main` with no stash.

## 1. 安全出生区域

`src/terrain/spawn.ts` carves a flat, obstacle-free pad at world center before the miner is placed.

| Constant | Value | Role |
| --- | ---: | --- |
| `SPAWN_HALF_WIDTH` | 96 | Half-width of the pad (6 miner radii) |
| `SPAWN_CLEAR_ABOVE` | 96 | Open air above the floor |
| `SPAWN_FLOOR_DEPTH` | 64 | Solid soil thickness under the floor |

The floor is cell-aligned to the local surface, air above it is cleared, and the pad itself is solid soil (no caves, ore, or loose rock in the standing layer). Two small copper hints are planted deeper in the floor, off to the sides, not on the standing surface. The miner is created with `placeMinerOnSpawn`: angle, `vx`, `vy`, and `omega` are all zero, standing on the floor at `floorY - MINER_RADIUS`. The old overlapping start caves and the `vy = 20` drop-in are gone.

A 100-seed idle test (no input, 2.5 s each) stays upright and can dig immediately at t = 0. No seed flipped past 90°.

## 2. 姿态辅助

`src/physics/poseAssist.ts` is a mild, player-only uprighting helper. It is called from `Game.fixedUpdate` after `stepMiner`, and is never run on explosive charges or loose rocks.

It engages only when the miner is supported, severely inverted (`|angle| ≥ 120°` from facing-down), and has been still for 0.35 s. It then applies a **limited torque** to `omega`. It never writes angle or position. Exact 180° inversion uses a sticky `prefer` direction so `atan2` does not chatter at the singularity. Assist stops once `|angle| ≤ 25°`, if the miner is icy, if linear speed exceeds 100 (blast / rock), or if the body has been truly airborne for more than 0.12 s (contact slop of a couple of frames is ignored, the same idea as the softlock detector).

`MAX_SPIN` is lowered from 7 to **5**, as suggested.

The first torque value tried (140) could not overcome floor friction plus `MINER_ANGULAR_DRAG`. The raw torque is therefore `POSE_ASSIST_TORQUE = 2800`, but the visible motion is capped at `POSE_ASSIST_MAX_OMEGA = 2.4` rad/s: a roughly two-second roll from 180° onto the feet, not a snap. The rest-snap in `collide.ts` is skipped while `|angle| > 25°`, otherwise the per-step Δω and the rolling `vx` would be zeroed and the flip would stall. Ice is unchanged: assist no-ops, and the rest-snap skip does not apply on ice either.

Softlock: a miner who is successfully rolling has linear speed above the still threshold, so the trap does not arm. A miner who is truly wedged in a tight inverted pocket may have assist-driven `omega` but almost no travel; `SoftlockSample.assisting` lets that case still count as still, so the 3 s `TRAPPED` path remains.

## 3. 宽通道挖掘

The center button now carves a near-to-far **rounded stadium** whose radius is `DIG_CENTER_RADIUS = 26` (width 52, miner diameter 32 plus margin). Side buttons keep the narrower `DIG_TUNNEL_RADIUS = 20` offset tunnels. Residual supports on both sides of the body are scored first, then the stroke advances near-to-far. The 4-connected “no mid-air hole” rule is unchanged.

`DIG_CELLS_PER_SECOND` is **90**, as suggested (was 70). At radius 26 that keeps a similar depth advance to the old 70 cells/s at radius 20, because a slice of the channel is wider. Base material costs are unchanged (the v0.5 table still holds). The center lane only applies `DIG_CENTER_COST_SCALE = 0.8`, so a metre of 前挖 is not automatically ~30% more expensive just because more cells are cleared. Softlock leftover-energy math uses the same scaled cost.

## 4. 单手操作

While a dig button is held, a horizontal slide onto another dig button switches the lane on the **same pointer id**. Leaving the row keeps the last lane; the hold is not dropped and does not become a swipe (existing multi-touch tests still pass). A modest 32 px vertical pad above the button row is included so a thumb can drift slightly. All lanes and the swipe already share one `digBudget`; a test checks that a one-finger switch does not reset it. Two buttons at once are not required.

## 5. 一致性

`laneChannel` / `pointInLaneChannel` in `DigSystem.ts` are the single geometry used by:

- `digFromBody` (actual carve)
- `collectLaneStartCandidates` / `queryLegalDig` (SoftlockDetector, read-only)
- `addLaneChannelPath` / `drawDigSector` (HUD indicator)

The idle HUD draws the wide center stadium more strongly, with fainter side tunnels; a held lane is emphasized. Cell-center slack (`+ CELL`) is shared by dig and query and is not drawn as an outline. Swipe digging is still the facing pie sector, which `queryLegalDig` already includes. Normal rolling is not treated as a trap; false-positive coverage from v0.5/v0.6 is intact.

## 6. 验收

New coverage is in `tests/gameplay-v07.test.ts` (15 tests):

- Constants match the suggested radius 26, rate 90, `MAX_SPIN` 5
- Spawn pose is at rest and the pad is flat; 100 random seeds stay upright and can dig at once
- `uprightError` at ±180°; torque-only apply (no angle/position writes); game-loop recovery from `Math.PI`
- Ice, rolling, and a brief pause do not engage assist
- Center-lane-only carve is wider than the miner and clears both side supports
- Center button in the game loop carves a passable downward shaft
- One-finger slide 前挖 → 左挖 with a shared budget; a sweep across all three buttons on one pointer
- Lane geometry is the same for carve, query, and the visual path

`tests/softlock.test.ts` leftover-energy trap now uses `digCost(HardRock) * DIG_CENTER_COST_SCALE - 0.2`, so it still describes “energy that cannot pay for any legal dig.”

## Tests and build

- `npm test`: **14 files, 143 tests, all passed** (vitest 2.1.9). v0.6 was 13 files / 128 tests; the previous 128 still pass.
- `npm run build`: type-check + Vite production build succeeded (`dist/assets/index-BDY4MiF4.js`, 95.32 kB / 32.72 kB gzip; `dist/assets/index-BdhaRB0t.css`, 0.65 kB / 0.35 kB gzip; `dist/index.html`, 1.20 kB / 0.65 kB gzip). v0.6’s JS bundle was 92.60 kB / 31.79 kB gzip; the bump is spawn, pose assist, shared channel geometry, and the indicator path.

## Measurements

**Measured on this Linux box, not a phone.** Google Chrome headless, local `vite preview` of the production `dist` build at `http://127.0.0.1:4179`, viewport 390×844 CSS px, `--force-device-scale-factor=2` (reported DPR 2), quality **均衡** (world DPR 1.75, UI DPR 2), seed 21. The same bench script as v0.6 was used (`scripts/bench-browser.mjs`; its markdown title still says v0.4). Screenshots and raw JSON: `/workspace/graviminer-v0.7-screenshots/`. Feature stills `09`–`11` (spawn platform, center channel, mid pose-assist flip) were captured in the same box Chrome; the pose-assist frame was staged from a 180° rest so the helper is visible.

| Window | v0.7 box Chrome | v0.6 box Chrome (prior recorded session) |
| --- | --- | --- |
| Overall avg FPS | 59.63 | 59.75 |
| Overall 1% low FPS | 37.34 | 42.66 |
| Overall P95 / max frame | 16.80 ms / 66.70 ms | 16.80 ms / 50.00 ms |
| Idle play avg / 1% low / P95 | 60.00 / 59.52 / 16.70 ms | 60.00 / 59.52 / 16.80 ms |
| Holding 前挖 avg / 1% low / max | 59.26 / 29.91 / 66.70 ms | 59.51 / 35.89 / 50.00 ms |

Idle matches the recorded v0.6 box pass. Digging 1% low and max frame are a bit worse in this session (29.91 / 66.70 ms vs 35.89 / 50.00 ms). 前挖 now clears a wider channel at 90 cells/s instead of 70, so a little more work per tick is expected. These two sessions were not back-to-back in the same Chrome process. This is not a phone measurement and is not a proven change of the live site.

JS heap (`performance.memory.usedJSHeapSize`, not GPU memory) in this session went 2,600,261 → 2,896,519 (+296,258 bytes). That counter is noisy because of garbage collection. It is not a claim that v0.7 uses a fixed amount more or less memory in a steady state.

### How to reproduce

```bash
npm run build
npx vite preview --host 127.0.0.1 --port 4179
# puppeteer-core is dev-only; not a game runtime dependency
node scripts/bench-browser.mjs --url http://127.0.0.1:4179 --out /workspace/graviminer-v0.7-screenshots
```

## Scope left out

- No new systems beyond the six feel items.
- No art rewrite; the dig indicator now draws the real lane stadiums instead of the old pie, which is a consistency change, not a visual restyle.
- WeChat mini-game package, any server, any remote leaderboard.
- No change to v0.6 resonance, explosives, biomes, loose rocks, daily vein, or replay rules, except the softlock “still” exception for a wedged pose-assist spin and the center-lane energy scale described above.
- Physics timestep stays 120 Hz. The loop, renderer, and platform adapter were not rewritten.

## Delivery

Local commit only, on `v0.7-smooth-descent`, author DavidHWaysin `<WaysinCricket@users.noreply.github.com>`. Nothing was pushed. The public GitHub remote is WaysinCricket/graviminer; `headlezmanny-source` was not used.
