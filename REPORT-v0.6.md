# GRAVIMINER v0.6 — Gameplay increment

**Branch:** `v0.6-gameplay` (local only; not pushed)  
**Base:** `v0.5-low-gravity` at `f7e4f86b3e08103dd034307010a16d00624d1b29`  
**Credit:** DavidHWaysin / WaysinCricket

This is an incremental gameplay update on top of v0.5. `v0.5-low-gravity` is left pointing at `f7e4f86` so the low-gravity / energy / softlock work stays a separate commit and PR later. The modern minimal UI, art, ore collect pop, 120 Hz physics, v0.5 physics and energy numbers, and SoftlockDetector behavior are unchanged in role. The player still only digs. The miner is never steered, jumped, or rotated directly. There is no CDN, backend, tracker, paid service, ad, or IAP. Runtime dependencies stay locally bundled. The WeChat-shaped platform adapter is unchanged in role and was not turned into an official mini-game package.

The live site was **not** updated in this pass. Nothing was pushed, no GitHub PR was opened, and GitHub Pages was not deployed. Phone FPS was **not** measured.

The five features came from `/workspace/claude-graviminer-fun-ideas.md` and were approved for production as a later-test increment.

## 1. 共振连挖 (Resonance)

`src/mining/ResonanceSystem.ts` tracks a 4-connected cluster of the same ore type. The first collect in a cluster is layer 1. Later collects that still belong to that cluster, with no gap longer than `RESONANCE_RESET = 1.5` s, add a layer up to `RESONANCE_MAX_LAYER = 5`. Digging a different (non-ore) material, or letting the timer lapse, resets the stack. Same-frame collects pass a batch set so emptying several cells in one tick still counts as one cluster.

| Layer | Score multiplier | Dig energy scale |
| --- | ---: | ---: |
| 1 | 1.00 | 1.00 |
| 2 | 1.25 | 0.88 |
| 3 | 1.60 | 0.76 |
| 4 | 2.10 | 0.64 |
| 5 | 2.80 | 0.52 |

`EnergySystem.collectOre` applies the score multiplier; `costScale` cheapens subsequent digs while the stack is live. Physics are not touched. The visual is a small layer number and a soft glow on the miner, plus a `N×` mark in the existing HUD, in the current Apple-like style.

## 2. 炸药矿 (Explosive ore)

Rare `Cell.OreExplosive` gems spawn from depth cell 35 onward (`p ≈ 0.0045`, slightly more common deeper, sometimes a 2-cell pair). Digging one spends `EXPLOSIVE_DIG_COST = 0.3` and starts a 2 s fuse. During the fuse the charge is a light circle rigid body (`stepMiner`): it can roll and be nudged by nearby digs. A blink and countdown ring are drawn in the existing gem language.

When the fuse ends, `explodeAt` first flags other explosive ore in range for a chain (`EXPLOSIVE_CHAIN_DELAY = 0.12` s), then collects ordinary gems in the radius, then carves a large solid circle (`EXPLOSIVE_RADIUS = 56`) and applies a radial impulse (`EXPLOSIVE_IMPULSE = 520`) to the miner, live charges, and loose rocks. The miner can be launched. There is no HP or damage stat. Mud bands do not spawn explosive ore.

## 3. 特殊地层 (Theme bands)

`src/terrain/biomes.ts` places deterministic theme bands every 300–500 m of depth, 70–120 m thick, alternating **ice crystal** then **soft mud**. Depth uses the existing meter scale (`(y − surface) / 12`; 1 m = 12 world units = 3 cells).

- **Ice:** cells are `Cell.Ice` (dig cost 0.35). Contact friction is `ICE_FRICTION = 0.08` instead of `MINER_FRICTION = 0.50`. The rest-snap that would pin a nearly still miner is weakened on ice, so the body keeps sliding and is harder to stop. HUD shows `深度 · 冰晶层`.
- **Mud:** cells are `Cell.Mud` (dig cost 0.12). Veins use a narrower band and an extra reject, so minerals are sparse. HUD shows `深度 · 软泥层`.

Quicksand and lava bubbles were explicitly left out of this pass.

## 4. 每日矿脉 + settlement replay

The title screen adds **每日矿脉**. That starts a run whose seed is an FNV-1a-style hash of the local calendar date (`YYYY-MM-DD`), so the map repeats for that day. The date key uses the device's local zone, not UTC.

On settlement the game-over card adds depth, highest resonance, the biggest collapse or blast (cell count), today's local best, and a **最佳瞬间** card. Replay is **not video**: `ReplayRecorder` samples miner position, angle, and dig-input at 30 Hz, then on `finishRun` picks a ~3 s window scored from blast / collapse / resonance events and motion, and loops a simplified trajectory (world ghost + a trail on the card). The camera follows the ghost on the game-over screen. Softlock is not updated in `gameover`.

Scores are written only to `localStorage` under `graviminer-daily-board` (today's last 10 plus one best per older date). No server, no WeChat, no account.

## 5. 悬空岩块 (Loose rock, capped)

Some rock / hard rock below depth cell 40 is marked `LooseRock` / `LooseHardRock` (slightly darker, fine cracks in the existing texture pass). After a dig or blast, `releaseUnsupportedLoose` flood-fills 4-connected loose cells. A component that still touches anchored (non-loose) solid stays in the terrain. A small unsupported piece (≤ `LOOSE_MAX_CELLS = 10`) becomes a circle rigid body, can fall, smash deeper terrain at `LOOSE_SMASH_SPEED = 140`, or pin the miner. Simultaneous live loose bodies are capped at `LOOSE_MAX_BODIES = 8`. Oversized or over-cap pieces are erased as dust, not simulated.

## Softlock

`SoftlockDetector` is unchanged in rules and stays **read-only**. Queries still run about four times per second, only while `phase === "playing"`, and never write terrain or spend energy. Existing inverted / narrow-cave / leftover-energy / free-fall / rest / pause tests still pass.

False-positive coverage added in this pass:

- A miner sliding on ice is not a confirmed trap.
- A miner mid-blast launch is not a confirmed trap.
- Replay / game-over playback does not run the detector (it is reset on `finishRun`).

A miner who is truly pinned by a fallen rock, still, and unable to make a legal dig, can still settle as `TRAPPED`. Explosions, ice, and loose bodies do not disable that path.

## Tests and build

- `npm test`: **13 files, 128 tests, all passed** (vitest 2.1.9). New coverage is in `tests/gameplay-v06.test.ts` (16 tests: resonance layers / reset / score mult, fuse + carve + impulse, chain detonation without HP, ice/mud bands and costs, ice travel vs rock, daily seed + local board, 3 s pose clip, daily title → summary, unsupported vs supported loose + body cap, ice-slide and mid-blast / replay softlock). `tests/layout.test.ts` now expects the title **每日矿脉** button. `tests/terrain.test.ts` allows the new cell types in deep chunks. The previous 112 tests, including all v0.5 softlock cases, still pass.
- `npm run build`: type-check + Vite production build succeeded (`dist/assets/index-B4u-3bld.js`, 92.60 kB / 31.79 kB gzip; `dist/assets/index-BdhaRB0t.css`, 0.65 kB / 0.35 kB gzip; `dist/index.html`, 1.20 kB / 0.64 kB gzip). v0.5’s JS bundle was 74.99 kB / 25.74 kB gzip; the bump is the five gameplay systems, settlement card, and new cell textures.

## Measurements

**Measured on this Linux box, not a phone.** Google Chrome headless, local `vite preview` of the production `dist` build at `http://127.0.0.1:4178`, viewport 390×844 CSS px, `--force-device-scale-factor=2` (reported DPR 2), quality **均衡** (world DPR 1.75, UI DPR 2), seed 21. The same bench script as v0.5 was used (`scripts/bench-browser.mjs`; its markdown title still says v0.4). Screenshots and raw JSON: `/workspace/graviminer-v0.6-screenshots/`.

Feature screenshots `09`–`14` were captured in the same box Chrome, with some states staged (resonance layer, a lit fuse, a loose body, and the settlement card) so the new UI is visible. They are not a live run from the title through 900 m.

| Window | v0.6 box Chrome | v0.5 box Chrome (prior session) |
| --- | --- | --- |
| Overall avg FPS | 59.75 | 59.75 |
| Overall 1% low FPS | 42.66 | 42.66 |
| Overall P95 / max frame | 16.80 ms / 50.00 ms | 16.70 ms / 50.00 ms |
| Idle play avg / 1% low / P95 | 60.00 / 59.52 / 16.80 ms | 60.00 / 59.52 / 16.80 ms |
| Holding 前挖 avg / 1% low / max | 59.51 / 35.89 / 50.00 ms | 59.51 / 35.89 / 50.00 ms |

Idle and digging averages matched the previous v0.5 box pass. Overall P95 is 16.80 ms vs 16.70 ms in that earlier session. The 50.00 ms digging max and 35.89 1% low are the same numbers as v0.5. These two sessions were not back-to-back in the same Chrome process. This is not a phone measurement and is not a proven change of the live site.

JS heap (`performance.memory.usedJSHeapSize`, not GPU memory) in this session went 3,240,979 → 3,988,025 (+747,046 bytes). That counter is noisy because of garbage collection. It is not a claim that v0.6 uses a fixed amount more memory in a steady state.

### How to reproduce

```bash
npm run build
npx vite preview --host 127.0.0.1 --port 4178
# puppeteer-core is dev-only; not a game runtime dependency
node scripts/bench-browser.mjs --url http://127.0.0.1:4178 --out /workspace/graviminer-v0.6-screenshots
```

## Scope left out

- Quicksand and lava bubbles (deferred by the brief).
- WeChat mini-game package, any server, any remote leaderboard, any video encoder.
- Loose pieces larger than 10 cells, or more than 8 simultaneous loose bodies — those are dusted, not simulated.
- No changes to v0.5 gravity, speed, spin, friction (except ice), angular drag, energy tank, or base dig costs for soil / clay / rock / hard rock.
- No rewrite of the loop, renderer, or platform adapter.

## Delivery

Changed sources plus the rest of the branch tree are staged at `/workspace/graviminer-v06-upload` (repo-relative paths, no `node_modules` or `dist`). Blob list: `/workspace/graviminer-v06-upload-blobs.txt`. The PR title and body are in `/workspace/graviminer-v0.6-pr-body.md`. The PR was not opened from this pass, and nothing was pushed.
