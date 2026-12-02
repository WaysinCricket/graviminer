# GRAVIMINER v0.5 — Operation Low Gravity

**Branch:** `v0.5-low-gravity` (local only; not pushed)  
**Base:** `origin/main` at `ee546c3` (Merge pull request #3, v0.4)  
**Credit:** DavidHWaysin / WaysinCricket

This is an incremental update on top of v0.4. The modern minimal UI, art, ore collect pop, and performance architecture are unchanged. The player still only digs. The miner is never steered, jumped, or rotated directly. There is no CDN, backend, tracker, paid service, ad, or IAP. Runtime dependencies stay locally bundled. The WeChat-shaped platform adapter is unchanged in role and was not turned into an official mini-game package.

The live site was **not** updated in this pass. Phone FPS was **not** measured.

## Physics

Fixed timestep is still 120 Hz (`FIXED_DT = 1/120`, `MAX_PHYSICS_STEPS = 6`). Default body parameters were replaced with the first-round v0.5 values and were **not** tweaked after regression:

| Constant | v0.4 | v0.5 (shipped) |
| --- | --- | --- |
| `GRAVITY` | 1450 | **650** |
| `MAX_SPEED` | 820 | **450** |
| `MAX_SPIN` | 16 | **7** |
| `MINER_FRICTION` | 0.62 | **0.50** |
| `MINER_ANGULAR_DRAG` | 1.4 | **1.8** |

`MINER_LINEAR_DRAG`, mass, radius, restitution, and the contact solver were left alone.

A headless rest / roll / impact check with these values (same floor fixture as the physics tests) showed: a dropped miner comes to rest with a contact gap of about −0.19 world units (not hovering, not sunk); a rightward slide produces clockwise spin (`min ω ≈ −6.56`, under the new cap); a `MAX_SPEED` impact does not tunnel the floor. Existing physics tests (rest, no-tunnel, rolling, inverted pose, tight corridor, buried-center escape) all passed, so the first-round numbers were kept.

## Energy

| Constant | v0.4 | v0.5 (shipped) |
| --- | --- | --- |
| `ENERGY_MAX` (run starts full) | 100 | **200** |
| Soil dig cost | 0.32 | **0.24** |
| Clay dig cost | 0.65 | **0.45** |
| Rock dig cost | 1.25 | **0.80** |
| Hard rock dig cost | 2.2 | **1.30** |
| `ENERGY_GRACE` | 2.4 s | **4 s** |

Ore energy grants and scores are unchanged. There is still no passive energy drain. Dig rate remains time-budgeted (`DIG_CELLS_PER_SECOND`).

## Softlock protection

`src/game/SoftlockDetector.ts` is a standalone detector. `queryLegalDig` in `DigSystem.ts` is a **read-only** query: it inspects swipe-reachable cells in the facing sector and immediately reachable 4-connected cells in the three hold-to-dig lanes, and checks whether remaining energy can pay for at least one of them. It never calls `setCell` or `spend`.

Expensive queries run about four times per second (`SOFTLOCK_CHECK_INTERVAL = 0.25`, plus one check on the first playing tick). The detector is updated only while `phase === "playing"`. Pause, settings, and backgrounding freeze its timers because `Game.tick` does not advance them on those screens.

**Confirmed trap (3 s auto-end, `TRAPPED`).** All of: the miner is still (`speed ≤ 18` and `|ω| ≤ 0.45`); there is no legal dig via any of the three buttons or a swipe (not merely “the body is inverted”); remaining energy is greater than zero but not enough, or no reachable diggable cell exists; this holds continuously for 3 seconds. Energy at exactly zero is left to the energy-grace path (`ENERGY_DEPLETED`) so a miner that can still roll onto ore is not cut short by the trap timer. Free fall is excluded because a falling miner is not still — contact flicker / slop bounce does not reset the timer by itself. A “无法脱困” countdown is shown during the 3 s window.

**Suspected deadlock (8 s prompt).** If the player keeps trying (any of the three buttons or a swipe) for 8 seconds with no effective progress — no cell actually carved, no score increase, no displacement ≥ 10, no heading change ≥ 0.3 rad — an in-run card offers 结束本局 / 继续尝试. This does not auto-end. Dismissing it resets the attempt timer. A confirmed-trap countdown is not also shown as this prompt.

**Settlement reasons.** `ENERGY_DEPLETED` (grace expired at zero energy), `TRAPPED` (confirmed trap countdown finished), `ABANDONED` (pause menu 结束本局, or the 8 s prompt). The game-over title changes with the reason.

**False-positive coverage** (automated): fully inverted with no legal upward dig ends as `TRAPPED`; inverted with reachable ceiling soil does not; a narrow shaft that can still be dug does not; leftover energy below the cheapest legal cell does; a mid-air fall does not; a normal rest on the starting surface for 6 s does not; pausing mid-countdown freezes the timer and resume continues it; queries stay at about 4 Hz.

## Tests and build

- `npm test`: **12 files, 112 tests, all passed** (vitest 2.1.9). New coverage is in `tests/softlock.test.ts` (inverted, narrow cave, residual energy, free fall, normal rest, pause/resume, query rate, 8 s prompt + abandon, pause-menu abandon, energy-grace reason) plus default tank / exact dig costs / 4 s grace in `tests/energy.test.ts` and a pause-menu 结束本局 layout check. Existing physics, digging, debris, cache, layout overlap, visual, and rAF tests still pass. The old smoke test that waited 3.3 s after energy hit zero was extended past the new 4 s grace window.
- `npm run build`: type-check + Vite production build succeeded (`dist/assets/index-DzT1MKhs.js`, 74.99 kB / 25.74 kB gzip; `dist/assets/index-BdhaRB0t.css`, 0.65 kB / 0.35 kB gzip; `dist/index.html`, 1.20 kB / 0.65 kB gzip). v0.4’s JS bundle was 69.02 kB / 23.75 kB gzip; the bump is the detector, prompt UI, and settlement copy.

## Measurements

**Measured on this Linux box, not a phone.** Google Chrome headless, local `vite preview` of the production `dist` build, viewport 390×844 CSS px, `--force-device-scale-factor=2` (reported DPR 2), quality **均衡** (world DPR 1.75, UI DPR 2), seed 21. Screenshots and raw JSON: `/workspace/graviminer-v0.5-screenshots/`.

| Window | v0.5 box Chrome | v0.4 box Chrome (prior session) |
| --- | --- | --- |
| Overall avg FPS | 59.75 | 59.88 |
| Overall 1% low FPS | 42.66 | 49.70 |
| Overall P95 / max frame | 16.70 ms / 50.00 ms | 16.70 ms / 33.40 ms |
| Idle play avg / 1% low / P95 | 60.00 / 59.52 / 16.80 ms | 60.00 / 59.52 / 16.80 ms |
| Holding 前挖 avg / 1% low / max | 59.51 / 35.89 / 50.00 ms | 59.76 / 44.78 / 33.40 ms |

Idle play matched the previous v0.4 box pass exactly. Average FPS while digging is still about 59.5. This v0.5 pass had a worse digging hitch (max 50.00 ms, 1% low 35.89) than that earlier v0.4 session (max 33.40 ms, 1% low 44.78). Those two sessions were not back-to-back in the same Chrome process; the v0.3 box pass had also seen a 49.90 ms digging max. This is not a phone measurement and is not a proven regression of the live site.

JS heap (`performance.memory.usedJSHeapSize`, not GPU memory) in this session went 2,598,824 → 3,773,999 (+1,175,175 bytes). That counter is noisy because of garbage collection (the recorded v0.4 session shrank). It is not a claim that v0.5 uses more memory in a steady state.

### How to reproduce

```bash
npm run build
npx vite preview --host 127.0.0.1 --port 4176
# puppeteer-core is dev-only; not a game runtime dependency
node scripts/bench-browser.mjs --url http://127.0.0.1:4176 --out /workspace/graviminer-v0.5-screenshots
```

Requires `/usr/bin/google-chrome` (or pass `--chrome`). The script is in `scripts/bench-browser.mjs`.

## Leftover issues

- Phone performance is still unknown. The figures above are from this Linux box’s Chrome and must not be quoted as device-frame-rate results.
- Digging can still hitch on this box (max 50.00 ms in this timed window). Physics reliability was not relaxed to hide that.
- The title-screen 设置 contrast issue from v0.4 is unchanged.
- Evicted chunks still regenerate from the seed; a very long fall can land on freshly generated terrain.
- There is still no WeChat mini-game package.
- Physics values are the requested first-round set. They passed rest / roll / impact checks and the existing suite, but they have not been play-tuned on a phone.

## Staging and PR

Changed sources are staged at `/workspace/graviminer-v05-upload` (repo-relative paths, no `node_modules` or `dist`). The PR title and body are in `/workspace/graviminer-v0.5-pr-body.md`. The PR was not opened from this pass, and nothing was pushed.
