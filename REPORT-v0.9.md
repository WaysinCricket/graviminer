# GRAVIMINER v0.9 — Operation Mortal Miner

**Branch:** `v0.9-mortal-miner` (local only; not pushed)  
**Base:** `origin/main` at `5e784dcf3a59036cbc490132c3d3bc0ab7f6da53` (merge of PR #6, v0.8). The local v0.8 tree at `3abd760` is identical (`e4587f8`).  
**Credit:** DavidHWaysin / WaysinCricket

Bug-fix increment only. No new mechanics, strata, art, or performance claims. Quality presets, wrap-around, theme layers, one-hand dig, resonance, and the ENERGY_MAX 200 cap are unchanged in role. Nothing was pushed, no GitHub PR was opened, and GitHub Pages was not deployed.

## 1. Center dig clipped to the forward half-plane

The center lane is still a stadium of radius `DIG_CENTER_RADIUS` (26). It is no longer a full capsule that covers the rear of the body.

| Rule | Value |
| --- | --- |
| Wide radius | `DIG_CENTER_RADIUS = 26` (unchanged) |
| Center cone | `halfAngle = π/2` (was `π`) |
| Clip | miner-local `(p - body) · facing >= 0` |
| Shared by | `pointInLaneChannel`, `digFromBody`, `queryLegalDig`, `laneAimPoint`, and the HUD path in `addLaneChannelPath` |

The drawn center channel now ends on a flat diameter through the miner, with no rear cap. Residual supports *beside* the body (on or slightly in front of the equator) stay reachable. Cells behind the body, including the floor under a fully inverted miner, are rejected by hit tests, legal-dig queries, and the reticle alike. Side lanes already sat inside that half-plane and are unchanged except for the same explicit clip.

`SOFTLOCK_PROGRESS_ANGLE` was removed; angle-only motion is no longer progress.

## 2. PoseAssist is a one-shot, 2-second recovery

After a grounded, non-ice inversion of at least 120° and 0.35 s of stillness, assist may run **once**, for at most `POSE_ASSIST_MAX_TIME = 2` seconds. Torque, `POSE_ASSIST_MAX_OMEGA`, and “never write angle or position” are unchanged.

- Success (`|angle| <= POSE_ASSIST_DONE_ANGLE`): the episode clears, so a later inversion can get a new attempt.
- Timeout: `failed = true`, no retry until the miner is upright again.
- A real interrupt (lost support, ice, or speed above `POSE_ASSIST_INTERRUPT_SPEED`) ends the attempt early **without** spending it.
- `PoseAssist.recovering` is true while the attempt is engaged or about to start, so SoftlockDetector waits before confirming a trap.

## 3. SoftlockDetector progress

Meaningful progress is now only:

- a score increase, or
- a *committed* net displacement of `SOFTLOCK_PROGRESS_DISTANCE = 24` from the progress home, held for `SOFTLOCK_PROGRESS_HOLD = 0.25` s.

These no longer count as progress: in-place spin, slight back-and-forth inside the 24-unit home, pose-assist motion itself, or digging that does not move the miner or raise the score. Stillness is decided by linear speed only (`SOFTLOCK_STILL_SPEED`); omega is ignored so a stuck spin cannot reset the trap. A live pose recovery pauses (does not reset) the 3 s trap countdown. After the attempt fails, and if there is still no legal dig, the run settles as **TRAPPED**.

## 4. Pose assist vs low-speed damping

Natural tumbling is kept. To shorten long inversions, the collision solver no longer damps or zeroes `omega` while the miner is tilted past `POSE_ASSIST_DONE_ANGLE`:

- narrow-channel (`count >= 3`) damping still cuts linear speed, not assist spin
- bounce rest-snap still settles linear velocity (so stillness can fire) but does not zero omega while inverted
- ice is unchanged: light linear settle, no assist, no hard snap

## 5. Fail conditions

All three settlement reasons still work and are covered by tests: **ENERGY_DEPLETED** (4 s grace), **TRAPPED** (confirmed no legal dig after recovery has finished), and **ABANDONED** (pause menu or the 8 s prompt). A normal rest on the spawn platform is not a trap.

## 6. Local energy-economy debug stats

`ENERGY_MAX` stays 200. Every run records, on `EnergySystem` and `Game`:

| Field | Meaning |
| --- | --- |
| `energyGained` | energy actually added to the tank after the cap |
| `energySpent` | energy actually spent (includes resonance and the center-lane 0.8 scale) |
| `energyCapped` | ore energy discarded because the tank was full |
| `duration` | seconds from `startRun` to settlement |
| `endReason` | `TRAPPED` / `ENERGY_DEPLETED` / `ABANDONED`, or `null` while playing |

Always recorded, including when the profiler is off. Read `Game.runStats` (live) or `Game.lastRunStats` (last settlement). When the performance overlay is on, the same line appears in the profiler HUD and is printed to the console at settlement as `[GRAVIMINER run] ...`. This is not a player-facing feature.

## Tests and build

- Full suite: 16 files, 171 tests, all passing (`npm test`).
- New: `tests/gameplay-v09.test.ts` (12 tests) covering rear-dig clip, one-shot recovery, failed recovery settlement, spawn-rest false death, wasted digging, energy depletion, abandon, and debug stats.
- Existing `tests/softlock.test.ts` helper `restThenArm` now waits out the 2 s recovery window before arming the trap, which is required by the v0.9 rule that a live recovery pauses confirmation.
- `npm run build` type-checks and writes `dist/`.

## Leftover risk

- Ice still has no pose assist; a long inversion on ice is intentional tumbling and must still be escaped by digging or sliding onto other ground.
- A bounce or narrow pocket can still take the full 2 s attempt; if the miner then has a legal dig, the run does not auto-end (same as before).
- Wasted digging that *does* slowly open a downward path will count once the miner stays 24 units from the home for 0.25 s. Slow carving that has not yet dropped the body can still surface the 8 s prompt; that is a prompt, not a false death, as long as a legal dig remains.
- The energy-economy numbers are for later judgement of resonance plus the center-dig discount; this change does not retune either.
