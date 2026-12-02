/**
 * Daily streak: consecutive calendar days (device local time) on which
 * the verse of the day was opened. Stored as two settings keys so no
 * schema migration is needed.
 */

import type { SettingResult } from "./SQLite";

function isoDay(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Record opening the verse of the day. Idempotent within a day: opening
 * twice does not double-count. A missed day resets the count to 1.
 * Returns the current streak count, or null when the stored count is
 * unreadable (callers must not treat that as zero). Never writes on an
 * unreadable read — a transient failure must not reset a real streak.
 */
export async function recordStreakDay(
  getSetting: (key: string) => Promise<SettingResult>,
  setSetting: (key: string, value: string) => Promise<boolean>,
): Promise<number | null> {
  const now = new Date();
  const today = isoDay(now);
  const last = await getSetting("streak_last");
  if (!last.ok) return null;
  if (last.value === null) {
    // Fresh install (no keys yet) starts at 1; a stored count with no
    // date is a partial read — never overwrite it.
    const count = await getSetting("streak_count");
    if (!count.ok || count.value !== null) return null;
    const wroteCount = await setSetting("streak_count", "1");
    const wroteLast = await setSetting("streak_last", today);
    return wroteCount && wroteLast ? 1 : null;
  }
  if (last.value === today) {
    // Already recorded today; a missing count must not zero the display.
    const count = await getSetting("streak_count");
    return !count.ok || count.value === null ? null : Number(count.value) || 0;
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (last.value === isoDay(yesterday)) {
    const count = await getSetting("streak_count");
    if (!count.ok || count.value === null) return null;
    const next = (Number(count.value) || 0) + 1;
    const wroteCount = await setSetting("streak_count", String(next));
    const wroteLast = await setSetting("streak_last", today);
    return wroteCount && wroteLast ? next : null;
  }
  // Lapsed: reset to 1 regardless of the old count.
  const wroteCount = await setSetting("streak_count", "1");
  const wroteLast = await setSetting("streak_last", today);
  return wroteCount && wroteLast ? 1 : null;
}

/** Current streak, or 0 when it has lapsed (last open was before
 * yesterday). A streak opened yesterday is still alive — opening today's
 * verse continues it. Returns 0 for a confirmed fresh install (no stored
 * keys at all), null when the stored values are unreadable (callers must
 * keep the old display, not zero it). */
export async function readStreak(
  getSetting: (key: string) => Promise<SettingResult>
): Promise<number | null> {
  const now = new Date();
  const last = await getSetting("streak_last");
  if (!last.ok) return null;
  if (last.value === null) {
    const count = await getSetting("streak_count");
    if (!count.ok || count.value !== null) return null;
    return 0;
  }
  const count = await getSetting("streak_count");
  if (!count.ok || count.value === null) return null;
  const n = Number(count.value) || 0;
  if (last.value === isoDay(now)) return n;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (last.value === isoDay(yesterday)) return n;
  return 0;
}
