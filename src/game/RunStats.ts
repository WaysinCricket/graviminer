import type { EndReason } from "./GameState";

/**
 * Local debug instrumentation for one run's energy economy.
 * Always recorded; not a player-facing feature. Read it off `Game.runStats`
 * / `Game.lastRunStats`, or from the profiler HUD / console when the
 * performance overlay is on.
 */
export interface RunDebugStats {
  /** Actual energy added to the tank after ENERGY_MAX capping. */
  energyGained: number;
  /** Actual energy spent (digs, including resonance and center-lane scale). */
  energySpent: number;
  /** Ore energy discarded because the tank was already at cap. */
  energyCapped: number;
  /** Seconds from startRun until settlement (or live time while playing). */
  duration: number;
  endReason: EndReason | null;
}

export function emptyRunStats(): RunDebugStats {
  return {
    energyGained: 0,
    energySpent: 0,
    energyCapped: 0,
    duration: 0,
    endReason: null,
  };
}

export function formatRunStats(stats: RunDebugStats): string {
  const reason = stats.endReason ?? "in-run";
  return (
    `t=${stats.duration.toFixed(1)}s  ` +
    `in=${stats.energyGained.toFixed(1)}  ` +
    `out=${stats.energySpent.toFixed(1)}  ` +
    `cap=${stats.energyCapped.toFixed(1)}  ` +
    reason
  );
}
