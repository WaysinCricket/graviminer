# GRAVIMINER — developer report

## What shipped

A playable HTML5 MVP, not a design-only document. TypeScript + Canvas 2D, no runtime npm libraries, no CDN, no backend. The player only digs, inside a sector locked to the miner's facing. The miner is a single 2D rigid body (gravity, mass, friction, angular momentum). Terrain is a 4-unit destructible mask with local marching-squares collision, procedural infinite-down strata, and chunk recycling.

## Approach

A general-purpose physics engine would have meant one body per dirt crumb or a poor bitmap story, so collision is custom: circle vs. a short iso-contour rebuilt around the miner each iteration. That matches the brief (fine mask, local contour updates, no per-pixel bodies) and stays cheap on a phone.

Energy is spent per dug cell by hardness. Ore is collected only on body contact, which restores energy and adds score. Game over uses a short grace window so a miner already rolling toward a vein can still be saved.

The platform adapter isolates `requestAnimationFrame`, pointer events, and `localStorage` so a WeChat mini-game port can swap the implementation without rewriting the core.

## Tests and build

Run on the development machine (this box, 2 Dec 2026, Australia/Perth):

- `npm test` — **33 passed** across physics (resting, tunneling, rolling spin, inversion, tight space, buried escape), terrain (determinism, walls, caves, veins, chunk recycle, dig sector), energy (costs, caps, grace window), and a headless run smoke test.
- `npm run build` — **passed**. `tsc --noEmit` plus Vite production output in `dist/` (~32 kB JS, relative asset paths, no CDN).

## Not in this MVP (on purpose)

Ads, IAP, liquid simulation, multiplayer, gear loadouts, audio, and a WeChat package. Visuals are procedural (no third-party game art).

## Pages

The workflow is in the repo. Pages is not enabled from here, and this report does not claim the public URL is live.

Credit: DavidHWaysin / WaysinCricket. In-game studio credit only: Polaris Productions.
