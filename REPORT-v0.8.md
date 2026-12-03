# GRAVIMINER v0.8 — More Strata

**Branch:** `v0.8-more-strata` (local only; not pushed)  
**Base:** `origin/main` at `702eb794ef9ddb3527d2aca5683e01be4d336a02` (merge of PR #5, v0.7). The local `v0.7-smooth-descent` tree at `fe9da2e` is identical to the merged remote feature commit `c36ed5f`.  
**Credit:** DavidHWaysin / WaysinCricket

This is a light increment on published v0.7: more theme-layer parameter variants, plus freer side rolling. Resonance, explosives, ice/mud, daily vein, local replay, loose rocks, safe spawn, pose assist, wide center dig, one-hand lane switch, and shared dig geometry are unchanged in role. There is no new control scheme, skill tree, shop, character, story, paid dependency, or art refactor. The miner is never steered, jumped, or rotated by a direct control. Phone FPS was **not** measured.

The live site was **not** updated. Nothing was pushed, no GitHub PR was opened, and GitHub Pages was not deployed.

## Design notes

Claude’s eight ideas (chat https://claude.ai/chat/439ac992-5c3c-4af0-9412-6a33e6f11c15) are implemented as terrain / parameter variants, not new systems. Theme bands still start after a 300–500 m first gap, then cycle:

`ice → mud → cave → magnet → bounce → brittle → hardband → sand`

A short blend zone at each edge lerps parameters and clamps them to safe ranges. HUD shows **过渡带** while the mix is mid-blend.

Hot-rock clusters are *not* their own band. They appear as reddish, extra-cost patches with denser ore, and they are skipped in a hard-rock band and its blend (`hardbandExclusive`).

**Nothing was cut.** Sand slump shipped in the softened, non-fluid form Claude recommended, with hard caps and a miner-safe radius. After the unit tests, it does not fill the body disk. If later play still feels trap-prone, the right next step is to lower `SAND_SLUMP_MAX_CELLS` or raise the cooldown — not to add a fluid sim.

## 1. 脆晶层

Digging brittle crystal cheaply shatters neighboring brittle cells (up to 8 extras at 0.4× cost). A fraction of those cells can become tiny shard bodies.

| Constant | Value | Role |
| --- | ---: | --- |
| `BRITTLE_SHATTER_MAX` | 8 | Extra cells per stroke |
| `BRITTLE_SHATTER_COST_SCALE` | 0.4 | Cost of each extra cell |
| `BRITTLE_DEBRIS_MAX` | 10 | Shard cap, **separate** from `LOOSE_MAX_BODIES` |
| `BRITTLE_DEBRIS_PER_STROKE` | 3 | Max new shards per stroke |
| `BRITTLE_DEBRIS_CHANCE` | 0.3 | Per-cell spawn chance |
| `digCost(Brittle)` | 0.22 | Cheaper than soil-adjacent rock |

If the shard cap is already full, further shards vanish immediately; they do not queue.

## 2. 磁铁层

Only already-exposed, free ores hop one cell at a time toward the miner. Buried veins stay put. Ores are not turned into physics bodies, so they cannot shove the miner. Hopping stops at the collect radius (`MINER_RADIUS + 2`).

| Constant | Value | Role |
| --- | ---: | --- |
| `MAGNET_RANGE` | 72 | Attraction cutoff |
| `MAGNET_HOP_INTERVAL` | 0.12 s | Time between hops |
| `MAGNET_HOP_CAP` | 12 | Max hops per tick |
| `MAGNET_ORE_WIDTH` | 0.8 | Slightly sparser veins |
| `MAGNET_ORE_ENERGY` | 0.85 | Slightly lower energy restore |

## 3. 硬岩夹层

A thin HardRock band (36–52 m, thinner than the 70–120 m theme default) with a winding soft/crack path 5 cells wide (soil, clay, or an occasional gap). Every row in the band has crack cells, and each row can step to the next via a 4-connected crack neighbor, so the band cannot energy-trap the player. Loose rock is not placed here.

## 4. 空洞层

Lower cave thresholds plus a honeycomb noise and slightly thicker worm caves. Loose rock is forced off in the cave band (including its blend), so cave ceilings do not shed a pile of loose bodies. Pose assist was tested on an inverted landing in a cave-like pocket.

## 5. 流沙层 (no fluid)

After a sand dig, up to 3 empty cells adjacent to remaining sand may refill, at most once every 0.5 s. Cells inside `SAND_SLUMP_SAFE_RADIUS` (32, ≥ miner radius + 12) are skipped. The miner body disk is never filled. Visual sand (`#D2B484`) stays distinct from mud.

| Constant | Value | Role |
| --- | ---: | --- |
| `SAND_SLUMP_MAX_CELLS` | 3 | Hard fill cap per event |
| `SAND_SLUMP_COOLDOWN` | 0.5 s | Frequency cap |
| `SAND_SLUMP_SAFE_RADIUS` | 32 | No slump near the miner |
| `digCost(Sand)` | 0.16 | Easy to dig, a bit above mud |

## 6. 热岩 (not liquid lava)

No HP and no damage-over-time. Dig cost 1.55 (above HardRock 1.30). Clusters are visually red with a glow, and ore width is doubled inside a cluster. They are not generated in a hard-rock band or its blend.

## 7. 回弹层

Third floor feel after ice (slip) and mud (sticky): friction 0.32, restitution 0.18. Impacts slower than 40 world units/s use 0.07 restitution so a narrow tunnel decays instead of jittering. Once nearly still, velocity is snapped to zero so SoftlockDetector stillness can arm on a true rest. Pose assist still runs (bounce is not treated as ice).

## 8. 层间过渡带

`THEME_BLEND_METERS = 16`, but never more than 30% of a band’s thickness, so a thin hardband keeps a real core. Mix lerps ore width (clamped 0.3–1.4), cave threshold adjust (−0.2–0.05), magnet / brittle / slump / bounce weights, and loose-rock allowance (0–1). Generation also coin-flips materials by mix so ice can fade into normal rock (and so on).

## Side bounds

**Approach chosen: cylindrical wrap**, not an infinitely wide world, and not merely pushing the walls out.

Why: the chunk key only stores 3 bits of `cx`, and `syncWindow` already loads every column in X for the vertical keep-window. Going infinitely wide is not cheap in this system. Widening from 5 to 7 columns would still leave hard walls and would grow the loaded set by 40%. Wrap reuses the same five columns and actually cancels the bedrock walls, which matches “有的边界可以取消.”

How it works:

- `WALL_CELLS` is 0. `generateCell` no longer plants side bedrock.
- Cell / chunk X wrap (`src/game/wrap.ts`). `getCell(-1)` is `getCell(WORLD_CELLS_X - 1)`.
- Horizontal noise is periodic (`fbmCylinder`) so the seam matches. Worm caves and hardband cracks use shortest-wrap distance.
- The miner’s `x` is **continuous** (it can go negative or past `WORLD_WIDTH`); only indexing wraps. The camera is no longer clamped to `[0, WORLD_WIDTH - viewWidth]`.
- Collision contours are built in that unwrapped neighborhood, so you collide with the other edge when you cross the seam.
- The renderer draws wrapped chunk copies and duplicate sprites when the camera looks across the join.

**Map change:** a given seed (including a daily date) does **not** produce the v0.7 layout, because X noise is now periodic and the theme cycle is longer. Determinism itself is unchanged.

## Tests and build

- `npx vitest run`: **159 tests, 15 files, all green** (143 inherited + 16 in `tests/gameplay-v08.test.ts`, plus updates to the side-wall, spawn, deep-cell, and “no liquid lava / no HP” assertions).
- `npm run build`: type-check + Vite production build succeeded (`dist/assets/index-B2zfwAtE.js`, 104.88 kB / 36.22 kB gzip; `dist/assets/index-BdhaRB0t.css`, 0.65 kB / 0.35 kB gzip; `dist/index.html`, 1.20 kB / 0.65 kB gzip). v0.7’s JS bundle was 95.32 kB / 32.72 kB gzip. The bump is the new layers, wrap, and HUD/render copies at the seam.

**Measured on this Linux box, not a phone.** Headless `Game.tick` / `generateCell` only (no Canvas, no Chrome, no device DPR). 627,200 `generateCell` calls: 1198.5 ms (~523k cells/s). `syncWindow(400)` loading 50 chunks: 78.6 ms. 600 idle `Game.tick(1/60)` frames (10 s of sim at 60 Hz, miner at rest on the spawn pad, seed `0x51a77e11`): 2785.2 ms wall time. These are not frame-rate numbers and are not phone results.

## Play notes

- Side walls are gone. Rolling off one edge continues on the other; the camera follows.
- Watch for **过渡带** on the depth label — ice/mud/bounce/sand can overlap there for a moment.
- Magnet stretches feel generous but restore 15% less energy and are a bit sparser.
- Hot rock is a red cluster, not a floor: it costs more to dig and pays with denser ore. It will not appear in a hard-rock band.
- Sand can nibble a just-dug lip behind you, but it will not close on the miner’s body. Keep moving or dig out; it is not a fluid.
- Daily vein maps for a calendar date will not match a pre-v0.8 run of the same date.

## Commands

```bash
npm test
npm run build
```
