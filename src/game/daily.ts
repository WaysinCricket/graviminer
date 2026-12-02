import { DAILY_BOARD_KEY } from "./constants";
import type { PlatformAdapter } from "../platform/types";

export interface DailyEntry {
  date: string;
  score: number;
  depth: number;
  at: number;
}

/** Local calendar date (box is already in the player's zone). */
export function dateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Stable unsigned seed for a calendar day so the vein repeats. */
export function dailySeed(date: string = dateKey()): number {
  let h = 2166136261;
  for (let i = 0; i < date.length; i++) {
    h ^= date.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h = (h >>> 0) || 1;
  return h;
}

export function loadDailyBoard(platform: PlatformAdapter): DailyEntry[] {
  const raw = platform.getStorage(DAILY_BOARD_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as DailyEntry[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e) => e && typeof e.date === "string" && typeof e.score === "number");
  } catch {
    return [];
  }
}

export function todaysBest(board: DailyEntry[], date: string = dateKey()): DailyEntry | null {
  let best: DailyEntry | null = null;
  for (const e of board) {
    if (e.date !== date) continue;
    if (!best || e.score > best.score || (e.score === best.score && e.depth > best.depth)) best = e;
  }
  return best;
}

export function recordDailyScore(
  platform: PlatformAdapter,
  entry: DailyEntry,
): DailyEntry[] {
  const board = loadDailyBoard(platform);
  board.push(entry);
  // Keep today's full list plus one best entry per older date, capped.
  const today = entry.date;
  const byDate = new Map<string, DailyEntry>();
  const todayRows: DailyEntry[] = [];
  for (const e of board) {
    if (e.date === today) todayRows.push(e);
    else {
      const prev = byDate.get(e.date);
      if (!prev || e.score > prev.score || (e.score === prev.score && e.depth > prev.depth)) {
        byDate.set(e.date, e);
      }
    }
  }
  todayRows.sort((a, b) => b.score - a.score || b.depth - a.depth);
  const trimmed = [...todayRows.slice(0, 10), ...byDate.values()].sort((a, b) => b.at - a.at);
  platform.setStorage(DAILY_BOARD_KEY, JSON.stringify(trimmed));
  return trimmed;
}
